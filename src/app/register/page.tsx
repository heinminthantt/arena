import { redirect } from "next/navigation";

/* Players cannot create accounts. Only the admin creates them,
   so the old register route goes straight to login. */
export default function Page() { redirect("/login"); }
