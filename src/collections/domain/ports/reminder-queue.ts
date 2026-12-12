export abstract class ReminderQueue {
  abstract enqueue(reminderId: string): Promise<void>;
}
