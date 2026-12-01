import { Form, Link } from '@inertiajs/react';

import { Button, Field, Input } from '@/components/ui';
import AuthLayout from '@/layouts/AuthLayout';

export default function Register() {
    return (
        <AuthLayout title="Create an account" description="Start collecting your photos into galleries.">
            <Form
                action="/register"
                method="post"
                resetOnError={['password', 'password_confirmation']}
                className="flex flex-col gap-4"
            >
                {({ errors, processing }) => (
                    <>
                        <Field label="Name" error={errors.name}>
                            <Input name="name" autoComplete="name" autoFocus required />
                        </Field>

                        <Field label="Email" error={errors.email}>
                            <Input type="email" name="email" autoComplete="email" required />
                        </Field>

                        <Field label="Password" error={errors.password}>
                            <Input type="password" name="password" autoComplete="new-password" required />
                        </Field>

                        <Field label="Confirm password" error={errors.password_confirmation}>
                            <Input type="password" name="password_confirmation" autoComplete="new-password" required />
                        </Field>

                        <Button type="submit" disabled={processing} className="mt-2 w-full">
                            {processing ? 'Creating account…' : 'Create account'}
                        </Button>

                        <p className="text-center text-sm text-zinc-500">
                            Already have an account?{' '}
                            <Link href="/login" className="font-medium text-zinc-900 underline underline-offset-4">
                                Log in
                            </Link>
                        </p>
                    </>
                )}
            </Form>
        </AuthLayout>
    );
}
