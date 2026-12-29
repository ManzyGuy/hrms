export default function Button({ children, variant = 'primary', className = '', ...props }) {
  const base = 'inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-DEFAULT font-label text-label-lg transition-colors duration-state-change disabled:opacity-60';
  const variants = {
    primary: 'bg-royal-purple text-on-royal-purple hover:bg-primary',
    secondary: 'bg-surface-container text-on-surface hover:bg-surface-container-high',
    ghost: 'text-royal-purple hover:bg-primary-tint',
    danger: 'bg-error text-on-error hover:bg-on-error-container',
  };
  return (
    <button className={`${base} ${variants[variant] || variants.primary} ${className}`} {...props}>
      {children}
    </button>
  );
}