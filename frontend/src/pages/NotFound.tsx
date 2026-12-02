import { ButtonLink } from '../components/ui';

export function NotFound() {
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p className="text-lg text-stone-700">The page you are looking for does not exist.</p>
      <ButtonLink to="/">Go to home page</ButtonLink>
    </div>
  );
}
