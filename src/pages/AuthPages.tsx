import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router";
import { z } from "zod";
import { Alert, Button, Field, Input } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";

function AuthShell({ title, children, footer }: { title: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm">
        <p className="mb-6 text-center text-2xl font-semibold tracking-tight text-teal-800">Procura</p>
        <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h1 className="mb-4 text-lg font-semibold text-slate-900">{title}</h1>
          {children}
        </div>
        <p className="mt-4 text-center text-sm text-slate-600">{footer}</p>
      </div>
    </div>
  );
}

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

export function LoginPage() {
  const { session, signIn } = useAuth();
  const navigate = useNavigate();
  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const login = useMutation({
    mutationFn: (v: z.infer<typeof loginSchema>) => api.auth.login(v.email, v.password),
    onSuccess: (res) => {
      signIn(res);
      navigate(res.memberships[0] ? `/orgs/${res.memberships[0].orgId}` : "/");
    },
  });

  if (session) return <Navigate to="/" replace />;
  const { errors } = form.formState;

  return (
    <AuthShell title="Sign in" footer={<>No account? <Link className="font-medium text-teal-700 hover:underline" to="/register">Create an organization</Link></>}>
      <form noValidate onSubmit={form.handleSubmit((v) => login.mutate(v))} className="space-y-4">
        {login.error && (
          <Alert>
            {login.error instanceof ApiError && login.error.code === "RATE_LIMITED"
              ? "Too many attempts. Wait a minute and try again."
              : login.error.message}
          </Alert>
        )}
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="username" aria-invalid={!!errors.email} {...form.register("email")} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...form.register("password")} />
        </Field>
        <Button type="submit" className="w-full" loading={login.isPending}>Sign in</Button>
      </form>
    </AuthShell>
  );
}

const registerSchema = z.object({
  fullName: z.string().trim().min(1, "Enter your name").max(120),
  email: z.string().trim().email("Enter a valid email"),
  password: z
    .string()
    .min(10, "At least 10 characters")
    .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "Use letters and digits"),
  organizationName: z.string().trim().min(2, "At least 2 characters").max(120),
  organizationSlug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, "Lowercase letters, digits and dashes"),
  currency: z.string().regex(/^[A-Z]{3}$/, "Three-letter code, e.g. USD"),
});
type RegisterValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const { session, signIn } = useAuth();
  const navigate = useNavigate();
  const form = useForm<RegisterValues>({ resolver: zodResolver(registerSchema), defaultValues: { currency: "USD" } });
  const register = useMutation({
    mutationFn: (v: RegisterValues) => api.auth.register(v),
    onSuccess: (res) => {
      signIn(res);
      navigate(`/orgs/${res.memberships[0]!.orgId}`);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        for (const [path, message] of Object.entries(err.fieldErrors())) form.setError(path as keyof RegisterValues, { message });
      }
    },
  });

  if (session) return <Navigate to="/" replace />;
  const { errors } = form.formState;
  const slugFromName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63);

  return (
    <AuthShell title="Create your organization" footer={<>Already have an account? <Link className="font-medium text-teal-700 hover:underline" to="/login">Sign in</Link></>}>
      <form noValidate onSubmit={form.handleSubmit((v) => register.mutate(v))} className="space-y-4">
        {register.error && <Alert>{register.error instanceof ApiError && register.error.code === "CONFLICT" ? "That email or organization URL is already taken." : register.error.message}</Alert>}
        <Field label="Your name" htmlFor="fullName" error={errors.fullName?.message}>
          <Input id="fullName" autoComplete="name" {...form.register("fullName")} />
        </Field>
        <Field label="Work email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message} hint="At least 10 characters with letters and digits">
          <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
        </Field>
        <Field label="Organization name" htmlFor="organizationName" error={errors.organizationName?.message}>
          <Input
            id="organizationName"
            {...form.register("organizationName", {
              onChange: (e) => {
                if (!form.getFieldState("organizationSlug").isDirty) form.setValue("organizationSlug", slugFromName(e.target.value));
              },
            })}
          />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <Field label="URL slug" htmlFor="organizationSlug" error={errors.organizationSlug?.message}>
              <Input id="organizationSlug" {...form.register("organizationSlug")} />
            </Field>
          </div>
          <Field label="Currency" htmlFor="currency" error={errors.currency?.message}>
            <Input id="currency" maxLength={3} {...form.register("currency", { setValueAs: (v: string) => v.toUpperCase() })} />
          </Field>
        </div>
        <Button type="submit" className="w-full" loading={register.isPending}>Create organization</Button>
      </form>
    </AuthShell>
  );
}

/** "/" → first organization, or sign-in. */
export function HomeRedirect() {
  const { session } = useAuth();
  if (!session) return <Navigate to="/login" replace />;
  const first = session.memberships[0];
  if (!first)
    return (
      <AuthShell title="No organization" footer={<Link to="/register" className="text-teal-700">Create one</Link>}>
        <p className="text-sm text-slate-600">Your account is not a member of any organization. Ask an admin to add you.</p>
      </AuthShell>
    );
  return <Navigate to={`/orgs/${first.orgId}`} replace />;
}
