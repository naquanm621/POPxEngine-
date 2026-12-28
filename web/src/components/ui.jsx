// Shared building blocks so the new screens match the check-in screen.
export const inputClass =
  'w-full bg-[#0e0e0e] border border-[#3a494b] focus:border-[#00f3ff] text-white text-sm px-3 py-2.5 rounded-lg outline-none transition';

export function Field({ id, label, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs text-[#00f3ff] uppercase font-semibold mb-1">
        {label}
      </label>
      {children}
    </div>
  );
}

export function Card({ title, eyebrow, children }) {
  return (
    <section className="relative w-full overflow-hidden bg-[#1c1b1b] border border-[#3a494b] rounded-xl shadow-2xl p-6">
      <div className="absolute top-0 left-0 w-1.5 h-full bg-[#00f3ff]" />
      {eyebrow && <p className="text-xs text-[#b9cacb] uppercase tracking-wider mb-1">{eyebrow}</p>}
      {title && <h2 className="text-xl font-bold text-white mb-4">{title}</h2>}
      {children}
    </section>
  );
}

export function PrimaryButton({ children, ...props }) {
  return (
    <button
      {...props}
      className="w-full bg-[#00f3ff] hover:bg-[#00dce6] disabled:opacity-50 text-black font-bold text-sm py-3 rounded-lg shadow-[0_0_15px_rgba(0,243,255,0.3)] transition active:scale-95"
    >
      {children}
    </button>
  );
}

export function ErrorText({ children }) {
  return children ? <p role="alert" className="text-xs text-red-400">{children}</p> : null;
}

export function Page({ title, subtitle, children }) {
  return (
    <main className="max-w-2xl mx-auto px-4 pt-10 pb-28 space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
        <p className="text-sm text-[#b9cacb] mt-1">{subtitle}</p>
      </header>
      {children}
    </main>
  );
}
