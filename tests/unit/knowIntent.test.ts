import { asksWhatYouKnow } from '../../src/features/ai-assistant/knowIntent'

describe('asking what it has learned about the person', () => {
  it('recognises the ways people ask', () => {
    for (const said of ['what do you know about me', 'What do you know about me?', 'what have you learned', 'What have you learned about me?', 'ok what do you remember about me', 'show me what you know', 'tell me what you know about me',
      'what have you noted about me', 'what do you know', 'what is in my notes', "what's in my notes", 'what are your notes', 'what have you got on me']) expect(asksWhatYouKnow(said), said).toBe(true)
  })

  it('leaves anything else to the assistant, including a question about something it may know', () => {
    for (const said of ['what do you know about the dentist schedule', 'what do I have today', 'what do you know about Sandra', 'forget that', 'remember that I like mornings', 'do you remember my sister', '', '   ', 'what do you know about me and my tasks for tomorrow please tell me all of it']) {
      expect(asksWhatYouKnow(said), said).toBe(false)
    }
  })
})
