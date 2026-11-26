import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/Feedback";
import { PageHeader } from "@/modules/admin-shell/PageHeader";
import { buyersFiltersFromParams } from "@/modules/crm/buyer-filters";
import { BuyersView } from "@/modules/crm/components/BuyersView";
import { loadBuyers } from "@/modules/crm/queries";

export const metadata: Metadata = { title: "Buyers" };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [buyers, params] = await Promise.all([loadBuyers(), searchParams]);
  return <BuyersView buyers={buyers} initialFilters={buyersFiltersFromParams(params)} />;
}

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <>
      <PageHeader title="Buyers" description="Everyone who buys from you: what they bought, when, and the terms you agreed." />
      <Suspense fallback={<Skeleton className="h-96 w-full" rounded="lg" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
