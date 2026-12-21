import { requirePettyCashAccess } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { getEfkReviewData, listLedgerBalances, listReviewCounts } from "@/modules/petty-cash/application/petty-cash-queries";
import { PettyCashView } from "@/modules/petty-cash/ui/petty-cash-view";

export default async function Page() {
  await requirePettyCashAccess();
  const [balances, reviewCounts, efkReview] = await Promise.all([listLedgerBalances(), listReviewCounts(), getEfkReviewData()]);
  return <PettyCashView balances={balances} reviewCounts={reviewCounts} efkReview={efkReview} today={todayInBogota()} />;
}
