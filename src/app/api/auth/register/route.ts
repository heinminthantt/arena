/* Account creation is admin-only. Players log in with the username
   and PIN the admin creates for them in /admin. */
export async function POST() {
  return Response.json(
    { error: "Accounts are created by the admin only. Ask your teacher for your username and PIN, then log in." },
    { status: 403 });
}
