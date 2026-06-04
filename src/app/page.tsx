import Link from "next/link";

export default async function HomePage() {
  return (
    <>
      <Link href={"/auth/login"}>Iniciar sesión</Link>
    </>
  );
}
