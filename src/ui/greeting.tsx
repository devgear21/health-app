/**
 * "Hello" over the person's name, as on the reference home screen: the greeting blurs in, each letter of the name
 * springs up from below its baseline, and the full stop drops in last. Screen readers hear one plain heading.
 */
export function Greeting({ name }: { name: string }) {
  let index = 0;
  const letters = [...name].map((char, position) => char === " "
    ? <span key={position}> </span>
    : <span key={position} className="greet-l" style={{ animationDelay: `${(0.55 + index++ * 0.05).toFixed(2)}s` }}>{char}</span>);
  return <h1 className="greet" aria-label={`Hello, ${name}`}>
    <span className="greet-hello" aria-hidden="true"><span className="greet-w">Hello</span></span>
    <span className="greet-name" aria-hidden="true"><span className="greet-clip">{letters}</span><span className="greet-dot" style={{ animationDelay: `${(0.65 + index * 0.05).toFixed(2)}s` }}>.</span></span>
  </h1>;
}
