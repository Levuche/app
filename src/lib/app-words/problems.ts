import type { Say } from './say.ts';

/*
 * What a section still needs, in the app's language. The checks
 * (blockProblems in ../blocks.ts) write it in English with the field's name
 * or the address inside, for agents too, so the ones people meet most are
 * told apart by their form here. Any other is said as it is written.
 */
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function sayProblem(problem: string, say: Say): string {
  const missing = /^Fill in ([^.]+)\.$/.exec(problem);
  if (missing) {
    const name = say(capital(missing[1]));
    // In English, and for a field with no translation, as it was written.
    return name === capital(missing[1])
      ? problem
      : say('Fill in: {what}', { what: name });
  }
  const said = say('Finish or remove what’s unfinished.');
  if (
    /^Finish or remove (the|\d+) unfinished /.test(problem) &&
    said !== 'Finish or remove what’s unfinished.'
  )
    return said;
  const link = /^“(.+)” isn’t a full link\. Start it with https:\/\/\.$/.exec(
    problem
  );
  if (link)
    return say('“{link}” isn’t a full link. Start it with https://.', {
      link: link[1],
    });
  const contact =
    /^“(.+)” looks like (an email address|a phone number)\. Use (\S+)\.$/.exec(
      problem
    );
  if (contact)
    return contact[2] === 'a phone number'
      ? say('“{link}” looks like a phone number. Use {address}.', {
          link: contact[1],
          address: contact[3],
        })
      : say('“{link}” looks like an email address. Use {address}.', {
          link: contact[1],
          address: contact[3],
        });
  return say(problem);
}
