/* Legacy guest-join endpoint, disabled: players cannot create
   player records. Only the admin creates accounts in /admin, and
   guest play stays on the device without a leaderboard record. */
export async function POST() {
  return Response.json(
    { error: "Accounts are created by the admin only. Ask your teacher for your username and PIN, then log in." },
    { status: 403 });
}
