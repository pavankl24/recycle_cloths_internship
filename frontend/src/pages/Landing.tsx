import { Link } from 'react-router';
import { ButtonLink, Card } from '../components/ui';

const steps = [
  { title: 'List your items', text: 'Tell us what clothes or household items you want to give away.' },
  { title: 'Choose who receives them', text: 'Pick a verified NGO, orphanage or person in need near you.' },
  { title: 'We come to your door', text: 'Choose a pickup time. The organization collects from your home.' },
];

export function Landing() {
  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-5 pt-2 text-center sm:pt-8">
        <h1 className="text-3xl font-extrabold leading-tight text-stone-900 sm:text-5xl">
          Give your unused things
          <br className="hidden sm:block" /> a second life
        </h1>
        <p className="mx-auto max-w-2xl text-lg text-stone-700 sm:text-xl">
          Donate clothes and household items to verified NGOs and people who need them — with free pickup from
          your doorstep.
        </p>
        <div className="mx-auto flex w-full max-w-md flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
          <ButtonLink to="/register?role=donor" className="w-full sm:w-auto">
            I want to donate
          </ButtonLink>
          <ButtonLink to="/register?role=ngo" variant="secondary" className="w-full sm:w-auto">
            We collect donations
          </ButtonLink>
        </div>
        <p className="text-base text-stone-600">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-800 underline underline-offset-4">
            Log in
          </Link>
        </p>
      </section>

      <section aria-labelledby="how-heading" className="flex flex-col gap-4">
        <h2 id="how-heading" className="text-center text-2xl font-bold">
          How it works
        </h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title}>
              <Card className="h-full">
                <span className="mb-3 grid size-11 place-items-center rounded-full bg-brand-100 text-xl font-bold text-brand-800">
                  {i + 1}
                </span>
                <h3 className="text-xl font-semibold">{s.title}</h3>
                <p className="mt-1 text-stone-700">{s.text}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
