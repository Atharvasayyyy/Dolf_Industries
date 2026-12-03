import type { SVGProps } from 'react';

/** Side-profile safety helmet, drawn for the sidebar's small icon size. */
export function JobHelmetIcon(props: SVGProps<SVGSVGElement>) {
  return <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M5 15c.2-5.8 3.9-10 8.4-10C18 5 21 8.8 21 14.8"/>
    <path d="M5 15 2.5 17.4c-.8.8-.6 1.3.6 1.6 4.4 1.1 8.5 1.4 12.1.1l6.1-2.1c.9-.3 1.1-.8.5-1.5L21 14.8c-4.8 1.2-10.1 1.5-16 .2Z"/>
    <path d="M4.4 17.6c4.2.9 7.6 1 10.7-.1l6.4-2"/>
    <path d="M16.1 5.5c-3.2.4-5.5 2.8-5.5 5.7 0 2.4 1.8 4.1 4.8 4.4M12 13.2c-.6-3.1 2.3-5.8 5.4-5.5"/>
    <path d="m18.8 18 .6 2.1c.2.7 1 .7 1.2 0l.4-2.9"/>
  </svg>;
}
