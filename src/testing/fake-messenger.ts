// Test double (unit tests only).
import {Message, Messenger} from '../core/ports';

export class FakeMessenger implements Messenger {
  readonly sent: Message[] = [];

  /** `reply(message)` produces the answer for a message; default: no answer. */
  constructor(private reply: (message: Message) => unknown = () => undefined) {}

  async send<R = void>(message: Message): Promise<R> {
    this.sent.push(message);
    return this.reply(message) as R;
  }

  /** Test helper: the types of everything sent so far. */
  types(): string[] {
    return this.sent.map((m) => m.type);
  }
}
