import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Link2Off } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar } from '@/components/avatar';
import { Band, Page } from '@/components/band';
import { EmptyState } from '@/components/empty-state';
import { PublicHeader } from '@/components/public-header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useT } from '@/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import { inviteQuery } from '@/lib/queries';
import { sessionQuery } from '@/lib/session';

export const Route = createFileRoute('/invite/$token')({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(inviteQuery(params.token));
    void context.queryClient.prefetchQuery(sessionQuery);
  },
  component: Invite,
});

function Invite() {
  const t = useT();
  const { token } = Route.useParams();
  const invite = useQuery(inviteQuery(token));
  const session = useQuery(sessionQuery);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const returnTo = `/invite/${token}`;

  const accept = useMutation({
    mutationFn: () => apiFetch(`/api/invites/${token}/accept`, { method: 'POST', body: '{}' }),
    onSuccess: async () => {
      const group = invite.data!.group;
      toast.success(t('joined', { group: group.name }));
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      await navigate({ to: '/groups/$groupId', params: { groupId: group.id } });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <div className="min-h-dvh">
      <div className="bg-sindura text-on-sindura">
        <PublicHeader showAuth={false} />
      </div>
      <Band innerClassName="pt-2 pb-10">
        <p className="text-on-sindura-muted">{t('inviteTitle')}</p>
        {invite.isPending ? (
          <Skeleton className="mt-2 h-11 w-64 bg-on-sindura/20" />
        ) : invite.data ? (
          <h1 className="mt-1 font-display text-4xl leading-[1.05] font-extrabold tracking-tight break-words sm:text-5xl">
            {invite.data.group.name}
          </h1>
        ) : null}
      </Band>
      <Page className="max-w-xl py-10">
        {invite.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : invite.isError ? (
          <EmptyState
            icon={Link2Off}
            title={t('inviteInvalid')}
            body={`${errorMessage(invite.error)}. ${t('inviteInvalidBody')}`}
            action={
              <Button asChild variant="outline">
                <Link to="/">{t('appName')}</Link>
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <Avatar name={invite.data.invitedBy.name} image={invite.data.invitedBy.image} />
              <p className="min-w-0">{t('inviteFrom', { name: invite.data.invitedBy.name })}</p>
            </div>
            {session.data ? (
              <Button size="lg" disabled={accept.isPending} onClick={() => accept.mutate()}>
                {t('inviteJoin', { group: invite.data.group.name })}
              </Button>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-kajal-muted">{t('inviteSignInFirst')}</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button asChild size="lg">
                    <Link to="/sign-up" search={{ redirect: returnTo }}>
                      {t('signUp')}
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <Link to="/sign-in" search={{ redirect: returnTo }}>
                      {t('signIn')}
                    </Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Page>
    </div>
  );
}
