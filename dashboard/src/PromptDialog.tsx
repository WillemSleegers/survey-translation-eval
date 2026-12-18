import { MessageSquareText } from 'lucide-react'
import { runRows, runs, type Pair } from '@/corpus'
import { itemPrompts } from '@/prompts'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

// A text as it was sent or came back, verbatim, under a muted label that isn't part of it.
function Verbatim({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground">{label}</p>
      <pre className="rounded-lg border bg-muted/50 p-3 font-mono text-xs whitespace-pre-wrap">
        {text}
      </pre>
    </div>
  )
}

// The prompts a run sent for a card's items, rebuilt from the run's settings and the
// corpus, with the model's replies where the run saved them.
export default function PromptDialog({
  runId,
  label,
  title,
  pairs,
}: {
  runId: string
  label: string
  title: string
  pairs: Pair[]
}) {
  const run = runs[runId]
  const items = pairs.flatMap((pair) => {
    const prompts = itemPrompts(run, runRows(runId), pair)
    return prompts ? [{ pair, ...prompts }] : []
  })
  if (!items.length) return null
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" aria-label={`Prompt: ${label}`}>
          <MessageSquareText />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{label}</DialogDescription>
        </DialogHeader>
        <div className="-mx-4 flex max-h-[70vh] flex-col gap-4 overflow-y-auto px-4">
          <Verbatim label="System prompt" text={items[0].system} />
          {items.flatMap(({ pair, prompts }) =>
            prompts.flatMap(({ label: part, prompt, reply }) => {
              const name = [items.length > 1 && pair.item.question_number, part]
                .filter(Boolean)
                .join(' ')
              if (!prompt)
                return [<p key={name} className="text-muted-foreground">{name}</p>]
              return [
                <Verbatim key={name} label={name} text={prompt} />,
                ...(reply !== undefined
                  ? [<Verbatim key={`${name} reply`} label="Reply" text={reply} />]
                  : []),
              ]
            }),
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
