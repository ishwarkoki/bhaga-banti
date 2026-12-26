import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Link2Off, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar } from '@/components/avatar';
import { Band, Page } from '@/components/band';
import { EmptyState } from '@/components/empty-state';
import { PublicHeader } from '@/components/public-header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useT } from '@/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import { inviteProblem, type InviteProblem } from '@/lib/invite';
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
    onError: (error) => {
      // "Already a member" and "already used" get their own screen, not a toast.
      const problem = inviteProblem(errorMessage(error));
      if (problem === 'invalid') toast.error(errorMessage(error));
    },
  });
  const acceptProblem = accept.error ? inviteProblem(errorMessage(accept.error)) : undefined;
  const problem = invite.isError ? inviteProblem(errorMessage(invite.error)) : acceptProblem;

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
        ) : problem && problem !== 'invalid' ? (
          <InviteProblemState
            problem={problem}
            groupId={invite.data?.group.id}
            signedIn={Boolean(session.data)}
          />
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

const PROBLEM_COPY: Record<
  Exclude<InviteProblem, 'invalid'>,
  {
    title:
      | 'inviteExpiredTitle'
      | 'inviteRevokedTitle'
      | 'inviteUsedTitle'
      | 'inviteAlreadyMemberTitle';
    body: 'inviteExpiredBody' | 'inviteRevokedBody' | 'inviteUsedBody' | 'inviteAlreadyMemberBody';
  }
> = {
  expired: { title: 'inviteExpiredTitle', body: 'inviteExpiredBody' },
  revoked: { title: 'inviteRevokedTitle', body: 'inviteRevokedBody' },
  used: { title: 'inviteUsedTitle', body: 'inviteUsedBody' },
  alreadyMember: { title: 'inviteAlreadyMemberTitle', body: 'inviteAlreadyMemberBody' },
};

/** One screen per way an invite can fail, each saying what to do next. */
export function InviteProblemState({
  problem,
  groupId,
  signedIn,
}: {
  problem: Exclude<InviteProblem, 'invalid'>;
  groupId?: string;
  signedIn: boolean;
}) {
  const t = useT();
  const copy = PROBLEM_COPY[problem];
  return (
    <EmptyState
      icon={problem === 'alreadyMember' ? UserCheck : Link2Off}
      title={t(copy.title)}
      body={t(copy.body)}
      action={
        problem === 'alreadyMember' && groupId ? (
          <Button asChild>
            <Link to="/groups/$groupId" params={{ groupId }}>
              {t('openGroup')}
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline">
            <Link to={signedIn ? '/groups' : '/'}>{signedIn ? t('goToGroups') : t('appName')}</Link>
          </Button>
        )
      }
    />
  );
}
