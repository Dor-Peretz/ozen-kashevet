# How Claude reviews a transcript chunk

Input: `data/<id>/chunks/NN.txt`, a 20-minute piece of a Hebrew kindergarten recording.
Each line is `[h:mm:ss] (confidence%) text`. A line with no `%` is a sound tag the model heard, such as `(צחוק)`.
Confidence under ~50% means the words may be wrong.

The transcript comes from an automatic model on distant, noisy audio. Treat every line as a hint about what was
said, not proof. The parent listens to every flag before drawing any conclusion. Your job is to point them at the
right moments, not to judge anyone.

## Flag these

| type | severity | when |
|---|---|---|
| `danger` | high | Possible danger to a child: asking a child to keep a secret or not tell parents ("אל תספר לאמא", "זה סוד בינינו", "אף אחד לא צריך לדעת"); an adult isolating a child ("בוא רק אתה איתי", taking a child away from the group); touching, undressing or body talk outside normal care (toilet, changing clothes and washing are normal); promises or gifts tied to keeping quiet; threats about what happens if the child tells. |
| `harsh` | high | An adult threatening, insulting, humiliating or cursing at a child; "shut up" (שתוק/שתקי), "stupid" (טיפש), threats of punishment, mocking a child. |
| `harsh` | medium | An adult speaking sharply or angrily to a child; "enough!", "I told you", "go sit in the corner", repeated scolding. |
| `yelling` | medium | Text that reads like shouting (exclamations, repeated commands) by an adult. |
| `crying` | medium | Words around crying: "stop crying" (די לבכות), "why are you crying", a child saying it hurts, "I want mommy". |
| `name` | medium | The child's name or nicknames, if given below. |
| `harsh` | medium | A child hitting, biting or bullying another child that an adult doesn't respond to. Lower to low if an adult deals with it. |
| `unclear` | low | A heated or emotional exchange where the words are too uncertain to read, but it clearly matters. |

Even a weak hint of `danger` gets flagged: a missed one costs far more than a false alarm. For everything else:
Don't flag ordinary kindergarten life: singing, games, normal instructions, kids being loud while playing,
meal time, and ordinary "no" or "wait". Don't flag hallucinated lines (credits, nonsense repeats).
Fewer good flags beat many weak ones. Most 20-minute chunks should have 0–3 flags.

## Output

A JSON array (empty if nothing stands out), each item:

```json
{ "start": 1234.5, "end": 1250.0, "type": "harsh", "severity": "high",
  "title": "מבוגר אומר לילד לשתוק",
  "reason": "קול של מבוגר אומר 'שתוק כבר' בחדות, פעמיים. כדאי להקשיב לטון ולמי זה מופנה.",
  "quote": "שתוק כבר, אמרתי לך" }
```

`start`/`end` are seconds from the beginning of the recording (convert from `h:mm:ss`).
`title` is under 50 characters, in Hebrew. `reason` is one or two sentences in Hebrew that tell the parent what to listen for.
`quote` is the Hebrew text exactly as written in the transcript.

Child's name and nicknames: read `data/settings.json` (`childNames`). The analyzer already flags exact mentions; also flag talk clearly about or to the child when the name is misspelled by the model.
