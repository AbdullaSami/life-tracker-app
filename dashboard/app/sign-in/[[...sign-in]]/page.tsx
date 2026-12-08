import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
      }}
    >
      <Suspense>
        <SignIn
          appearance={{
            variables: {
              colorPrimary: "#0E6B5C",
              colorForeground: "#1F2A27",
              colorBackground: "#FFFFFF",
              fontFamily: "var(--font-stack)",
              borderRadius: "14px",
            },
          }}
        />
      </Suspense>
    </main>
  );
}
