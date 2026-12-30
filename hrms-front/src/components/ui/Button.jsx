export default function Button({ children, variant = 'primary', size = 'md', className = '', type = 'button', ...props }) {
  const base = 'inline-flex items-center justify-center gap-gutter-sm rounded-DEFAULT font-label text-label-lg transition-colors duration-state-change disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-purple/40';
  const sizes = {
    sm: 'px-gutter-md py-gutter-xs min-h-[36px] text-label-md',
    md: 'px-gutter-lg py-gutter-sm min-h-[44px] text-label-lg',
    lg: 'px-gutter-xl py-gutter-md min-h-[52px] text-label-lg',
  };
  const variants = {
    primary: 'bg-royal-purple text-on-royal-purple hover:bg-primary active:bg-primary',
    secondary: 'bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-high active:bg-surface-container-highest',
    ghost: 'text-royal-purple hover:bg-primary-tint active:bg-primary-soft',
    danger: 'bg-error text-on-error hover:bg-on-error-container active:bg-on-error-container',
    gold: 'bg-capital-gold text-on-capital-gold hover:bg-secondary active:bg-secondary',
  };
  return (
    <button type={type} className={`${base} ${sizes[size] || sizes.md} ${variants[variant] || variants.primary} ${className}`} {...props}>
      {children}
    </button>
  );
}