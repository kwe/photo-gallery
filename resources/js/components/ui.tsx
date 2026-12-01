import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import { useEffect, useRef } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

const variants: Record<Variant, string> = {
    primary: 'bg-zinc-900 text-white shadow-sm hover:bg-zinc-700 disabled:bg-zinc-400',
    secondary: 'bg-white text-zinc-900 ring-1 ring-zinc-200 shadow-xs hover:bg-zinc-50 disabled:text-zinc-400',
    danger: 'bg-red-600 text-white shadow-sm hover:bg-red-500 disabled:bg-red-300',
    ghost: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
};

export function Button({
    variant = 'primary',
    className = '',
    ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
    return (
        <button
            type="button"
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
            {...props}
        />
    );
}

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
    return (
        <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-zinc-800">{label}</span>
            {children}
            {error && <span className="text-sm text-red-600">{error}</span>}
        </label>
    );
}

const control =
    'w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs ring-1 ring-zinc-200 placeholder:text-zinc-400 focus:ring-2 focus:ring-zinc-900 focus:outline-none';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
    return <input className={control} {...props} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
    return <textarea className={`${control} resize-none`} rows={3} {...props} />;
}

export function Modal({
    open,
    onClose,
    title,
    children,
}: {
    open: boolean;
    onClose: () => void;
    title: string;
    children: ReactNode;
}) {
    const dialog = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        if (open) dialog.current?.showModal();
        else dialog.current?.close();
    }, [open]);

    return (
        <dialog
            ref={dialog}
            onClose={onClose}
            onClick={(event) => event.target === dialog.current && onClose()}
            className="m-auto w-full max-w-md rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-zinc-950/40 backdrop:backdrop-blur-sm"
        >
            {open && (
                <div className="flex flex-col gap-5 p-6">
                    <h2 className="text-lg font-semibold text-zinc-900">{title}</h2>
                    {children}
                </div>
            )}
        </dialog>
    );
}
