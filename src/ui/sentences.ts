/**
 * 대사 한 줄을 문장으로 나눈다. 마침표, 물음표, 느낌표(말줄임표 포함) 뒤의 띄어쓰기에서 나누고, 나눈 조각을 빈칸 하나로 이으면 원문과 같다.
 * 화면은 문장마다 한 덩이로 묶어, 줄이 넘치면 문장 사이에서 먼저 꺾는다(ui/hud.ts, style.css의 .sentence).
 */
export function sentencesOf(text: string): string[] {
  return text.split(/(?<=[.?!])\s+/).filter((sentence) => sentence !== '');
}

/** 뒤 낱말과 묶는 말. 한 글자 낱말(잘, 저, 넌, 꼭, 내), 늘 뒷말을 꾸미는 "드라코"(드라코 게임, 드라코 님들)와 "결승"(결승 진출), "~의"다 */
const LEADS = /^(?:[가-힣]|드라코|결승|[가-힣]+의)$/;
/** 앞 낱말과 묶는 말. 매인 말("쓸 만한 게", "있을 것", "깔아 둔 거", "깃털 하나가")과 이름 뒤의 "선수"(토리 선수)다 */
const LEANS = /^(?:것|게|거|걸|건|수|줄|때|선수|하나[가-힣]?)[.,?!]*$/;

/**
 * 문장을 줄 끝에서 떼지 않을 묶음으로 나눈다. 꾸미는 말과 매인 말이 줄 끝에 홀로 남지 않게 하고("뛸 / 수 있잖아", "있을 / 것 같은데"),
 * 문장 끝의 서술어는 앞 낱말과 묶어 한 낱말만 다음 줄로 떨어지지 않게 한다("황야를 / 달렸다"). 나눈 조각을 빈칸 하나로 이으면 문장과 같다.
 */
export function phrasesOf(sentence: string): string[] {
  const phrases: string[] = [];
  const words = sentence.split(' ');
  words.forEach((word, i) => {
    const joins = i > 0 && (LEADS.test(words[i - 1]) || LEANS.test(word) || i === words.length - 1);
    if (joins) phrases[phrases.length - 1] += ` ${word}`;
    else phrases.push(word);
  });
  return phrases;
}
