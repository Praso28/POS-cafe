"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, isDemoMode } from "@/lib/demo";

export function LoginForm() {
    const searchParams = useSearchParams();
    const [isLoading, setIsLoading] = useState(false);
    const formRef = useRef<HTMLFormElement>(null);
    const redirectTo = searchParams.get("redirectTo") || "";
    const noRole = searchParams.get("error") === "no-role";
    const { toast } = useToast();

    async function handleSubmit(formData: FormData) {
        setIsLoading(true);
        formData.set("redirectTo", redirectTo);
        try {
            const result = await signIn(formData);
            if (result?.error) {
                toast({
                    variant: "destructive",
                    title: "Login failed",
                    description: result.error,
                });
            }
        } finally {
            setIsLoading(false);
        }
    }

    function fillDemo(email: string) {
        const form = formRef.current;
        if (!form) return;
        (form.elements.namedItem("email") as HTMLInputElement).value = email;
        (form.elements.namedItem("password") as HTMLInputElement).value = DEMO_PASSWORD;
        form.requestSubmit();
    }

    return (
        <Card className="w-full max-w-md mx-4 shadow-xl">
            <CardHeader className="text-center space-y-2">
                <div className="mx-auto w-16 h-16 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center mb-4">
                    <span className="text-2xl text-white font-bold">☕</span>
                </div>
                <CardTitle className="text-2xl font-bold">Welcome Back</CardTitle>
                <CardDescription>Sign in to your café POS account</CardDescription>
            </CardHeader>
            <CardContent>
                {noRole && (
                    <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                        Your account has no staff role yet. Ask an admin to assign one.
                    </p>
                )}
                <form ref={formRef} action={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="email">Email</Label>
                        <Input
                            id="email"
                            name="email"
                            type="email"
                            placeholder="staff@cafe.com"
                            autoComplete="username"
                            required
                            className="h-12"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="password">Password</Label>
                        <Input
                            id="password"
                            name="password"
                            type="password"
                            placeholder="••••••••"
                            autoComplete="current-password"
                            required
                            minLength={6}
                            className="h-12"
                        />
                    </div>

                    <Button
                        type="submit"
                        className="w-full h-12 text-lg font-semibold"
                        disabled={isLoading}
                    >
                        {isLoading ? "Please wait..." : "Sign In"}
                    </Button>
                </form>

                {isDemoMode() && (
                    <div className="mt-6 border-t pt-4">
                        <p className="mb-3 text-center text-sm text-gray-600">
                            Live demo: sign in as one of the sample staff accounts
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                            {DEMO_ACCOUNTS.map((account) => (
                                <Button
                                    key={account.email}
                                    type="button"
                                    variant="outline"
                                    disabled={isLoading}
                                    onClick={() => fillDemo(account.email)}
                                >
                                    {account.label}
                                </Button>
                            ))}
                        </div>
                    </div>
                )}

                <p className="mt-6 text-center text-xs text-gray-500">
                    Staff accounts are created by an admin. There is no public sign-up.
                </p>
            </CardContent>
        </Card>
    );
}
