import { NoResultsArt } from '../../components/illustrations';
import { ButtonLink, EmptyState } from '../../components/ui';
import { useDocumentTitle } from '../../hooks/useMisc';

export function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <EmptyState
        illustration={<NoResultsArt />}
        title="We couldn’t find that page"
        description="The link may be old or mistyped."
        action={<ButtonLink to="/">Go to the home page</ButtonLink>}
      />
    </div>
  );
}
