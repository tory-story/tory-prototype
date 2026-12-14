/**
 * 대사 한 줄을 문장으로 나눈다. 마침표, 물음표, 느낌표(말줄임표 포함) 뒤의 띄어쓰기에서 나누고, 나눈 조각을 빈칸 하나로 이으면 원문과 같다.
 * 화면은 문장마다 한 덩이로 묶어, 줄이 넘치면 문장 사이에서 먼저 꺾는다(ui/hud.ts, style.css의 dialogue-sentence).
 */
export function sentencesOf(text: string): string[] {
  return text.split(/(?<=[.?!])\s+/).filter((sentence) => sentence !== '');
}

/**
 * 문장을 줄 끝에서 떼지 않을 묶음으로 나눈다. 한 글자 낱말(잘, 수, 저, 넌, 꼭, 내)은 뒤 낱말과 묶어
 * "잘 / 뛸"이나 "뛸 / 수 있잖아"처럼 꾸밈말과 매인 말이 줄 끝에 홀로 남지 않게 한다. 나눈 조각을 빈칸 하나로 이으면 문장과 같다.
 */
export function phrasesOf(sentence: string): string[] {
  const phrases: string[] = [];
  let pending = '';
  for (const word of sentence.split(' ')) {
    const joined = pending === '' ? word : `${pending} ${word}`;
    if (/^[가-힣]$/.test(word)) {
      pending = joined;
      continue;
    }
    phrases.push(joined);
    pending = '';
  }
  if (pending !== '') phrases.push(pending);
  return phrases;
}
