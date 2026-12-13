# Database

This frontend has **no database** and never connects to one. All persistent data
belongs to procura-be (PostgreSQL) and is reached only through its REST API. See
procura-be `DATABASE.md` for the schema.

The only data stored in the browser is the session in `localStorage` under
`procura.session`: the token, the user profile and the membership list. It is
cleared on sign-out, when the token expires, or after any 401 response.
