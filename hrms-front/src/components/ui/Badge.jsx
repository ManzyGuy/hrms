const variants = {
  primary: 'bg-primary-tint text-royal-purple border border-royal-purple/20',
  success: 'bg-success-container text-on-success-container border border-success/20',
  warning: 'bg-warning-container text-on-warning-container border border-warning/20',
  error: 'bg-error-container text-on-error-container border border-error/20',
  gold: 'bg-gold-tint text-secondary border border-capital-gold/20',
  neutral: 'bg-surface-container text-on-surface border border-outline-variant',
};

export default function Badge({ children, variant = 'neutral', className = '', dot = false }) {
  return (
    <span className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${variants[variant] || variants.neutral} ${className}`}>
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}