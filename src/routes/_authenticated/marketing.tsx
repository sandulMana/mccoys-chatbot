import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

// Marketing Review is only shown to people who signed in as Marketing Team.
export const Route = createFileRoute('/_authenticated/marketing')({
  beforeLoad: ({ context }) => {
    if (context.role !== 'marketing') throw redirect({ to: '/studio' });
  },
  component: () => <Outlet />,
});
