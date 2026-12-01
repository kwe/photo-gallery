import { Form, Link } from '@inertiajs/react';

import { Button, Field, Input } from '@/components/ui';
import AuthLayout from '@/layouts/AuthLayout';

export default function Login() {
    return (
        <AuthLayout title="Log in" description="Welcome back. Log in to see your galleries.">
            <Form action="/login" method="post" resetOnError={['password']} className="flex flex-col gap-4">
                {({ errors, processing }) => (
                    <>
                        <Field label="Email" error={errors.email}>
                            <Input type="email" name="email" autoComplete="email" autoFocus required />
                        </Field>

                        <Field label="Password" error={errors.password}>
                            <Input type="password" name="password" autoComplete="current-password" required />
                        </Field>

                        <label className="flex items-center gap-2 text-sm text-zinc-600">
                            <input type="checkbox" name="remember" value="true" className="rounded border-zinc-300" />
                            Remember me
                        </label>

                        <Button type="submit" disabled={processing} className="mt-2 w-full">
                            {processing ? 'Logging in…' : 'Log in'}
                        </Button>

                        <p className="text-center text-sm text-zinc-500">
                            No account yet?{' '}
                            <Link href="/register" className="font-medium text-zinc-900 underline underline-offset-4">
                                Create one
                            </Link>
                        </p>
                    </>
                )}
            </Form>
        </AuthLayout>
    );
}
