import type { Audience, Person } from './types.ts'
export type Lesson = { id: string; title: string; body: string; image: string; video: string }
/** `right` never leaves the server except for whoever writes courses. */
export type Question = { id: string; text: string; options: string[]; right?: number }
export type Exam = {
  questions: Question[]
  /** Percentage of right answers to pass. */
  pass: number
  /** Hours to wait after failing. */
  wait: number
}
export type CourseState = 'new' | 'started' | 'waiting' | 'passed'
export type CourseCard = { id: string; name: string; summary: string; image: string; color: string; open: boolean; roles: Audience; lessons: number; done: number; exam: boolean; practical: boolean; state: CourseState; passedAt: number | null }
export type CourseFull = Omit<CourseCard, 'lessons' | 'done' | 'exam'> & {
  lessons: Lesson[]; done: string[]; exam: Exam | null; examPassed: boolean; score: number | null
  /** When they can try the exam again. */
  retryAt: number; canEdit: boolean; canSign: boolean
}
export type Pupil = { person: Person; done: number; score: number | null; examPassed: boolean; tries: number; state: CourseState; passedAt: number | null; by: string }
