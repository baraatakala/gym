import { ButtonLink } from '@/components/ui/Button';

export function NotFoundPage({ title = 'Page not found' }: { title?: string }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-4 px-4 py-16">
      <h1 className="display text-[44px]">{title}</h1>
      <p className="text-[16px] text-ink-2">The link may be old, or the item was deleted.</p>
      <ButtonLink to="/" variant="primary">
        Go to Today
      </ButtonLink>
    </div>
  );
}
