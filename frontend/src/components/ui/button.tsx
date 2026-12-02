import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';
const variants = cva('btn', { variants: { variant: { default: 'btn-primary', outline: 'btn-outline', ghost: 'btn-ghost', destructive: 'btn-danger' } }, defaultVariants: { variant: 'default' } });
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof variants> { asChild?: boolean; size?: 'sm' | 'md' | 'lg' }
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, asChild, size = 'md', ...props }, ref) => {
  const Component = asChild ? Slot : 'button';
  return <Component ref={ref} className={cn(variants({ variant }), `btn-${size}`, className)} {...props} />;
});
Button.displayName = 'Button';
