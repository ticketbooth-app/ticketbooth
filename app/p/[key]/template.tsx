export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="motion-safe:animate-in motion-safe:fade-in duration-300">{children}</div>;
}
