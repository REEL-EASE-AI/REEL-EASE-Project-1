import { asksToUndo } from '../../src/features/ai-assistant/undoIntent'

describe('telling ORA to take back what it just did', () => {
  it('recognises the ways people say it, in the chat or out loud', () => {
    for (const said of [
      'undo', 'Undo.', 'undo that', 'Undo it please', 'undo that!', 'please undo that', 'ok undo', 'no, undo that', 'Wait, undo that',
      'undo everything', 'undo the last change', 'revert that', 'revert', 'reverse that',
      'cancel that', 'scrap that', 'forget that', 'forget it', 'discard those changes',
      'take that back', 'take it back please', 'put it back', 'put that back the way it was',
      'never mind', 'Nevermind', 'never mind that', 'nope, never mind it',
      'I changed my mind', 'changed my mind about that', 'actually I changed my mind',
      "don't do that", 'do not do that', "I didn't mean that", 'I did not mean it',
      'that was a mistake', "that's wrong", "that's not what I asked", 'not what I wanted', 'wrong one',
      'that\u2019s wrong', 'don\u2019t do that', // a curly apostrophe is the same as a straight one
    ]) expect(asksToUndo(said), said).toBe(true)
  })

  it('does not take a different request, or a task that contains the word, for an undo', () => {
    for (const said of [
      'Undo the formatting on my report task', 'Add a task: undo the last deploy', 'Cancel that appointment with Sam', 'Cancel my gym membership',
      'never mind the dishes', 'Forget about the dentist', 'What can you undo?', 'How do I undo a change?', 'Can you undo that and put it on Tuesday instead?',
      'Remind me to put it back on the shelf', 'I changed my mind about the colour of the app', 'Delete it', 'No', 'Stop', 'Yes', 'hello', '', '   ',
      'undo '.repeat(20),
    ]) expect(asksToUndo(said), said).toBe(false)
  })
})
