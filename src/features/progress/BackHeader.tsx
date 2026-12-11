import { Link } from 'react-router-dom';

export function BackHeader({
  to = '/progress',
  label = 'Progress',
  title,
}: {
  to?: string;
  label?: string;
  title: string;
}) {
  return (
    <>
      <Link to={to} className="back">
        ‹ {label}
      </Link>
      <h1>{title}</h1>
    </>
  );
}
