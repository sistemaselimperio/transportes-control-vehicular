"use client";

import { RemissionReview } from "./remission-review";
import { RemissionUpload } from "./remission-upload";
import { InlineError } from "./inline-error";
import { useRemissionDraft } from "./use-remission-draft";

/**
 * Creates a request. Two ways in: upload the remission (PDF or photo), which the AI reads into a review the
 * user edits and confirms, or type the data by hand (address, weight and hour are required, the remission
 * number is optional). Nothing is created until the user confirms. The vehicle is assigned later by Leidy and
 * the server checks the window and the remission again.
 */
export function EnturnForm({
  turnDayId,
  addresses,
  onDone,
}: {
  turnDayId: number;
  addresses: readonly string[];
  onDone: (message: string) => void;
}) {
  const state = useRemissionDraft({ turnDayId, onDone });

  return (
    <div className="space-y-3">
      {!state.open && <RemissionUpload busy={state.busy} reading={state.reading} onPickFile={(file) => void state.readFile(file)} onManual={state.startManual} />}
      <InlineError error={state.notice} />
      {state.open && (
        <RemissionReview
          draft={state.draft}
          filePath={state.filePath}
          preview={state.preview}
          taken={state.taken}
          checkedNumber={state.checkedNumber}
          checking={state.checking}
          aiDraft={state.aiDraft}
          reading={state.reading}
          error={state.error}
          busy={state.busy}
          pending={state.pending}
          addresses={addresses}
          onChange={state.updateDraft}
          onChangeRemissionNumber={state.changeRemissionNumber}
          onCheckNumber={(value) => void state.checkNumber(value)}
          onPickFile={(file) => void state.readFile(file)}
          onSubmit={state.submit}
          onCancel={state.close}
        />
      )}
    </div>
  );
}
