import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { IssueBody, loadIssue } from "../../components/issue";

export const dynamic = "force-dynamic";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const issue = loadIssue((await params).id);
  if (!issue) notFound();
  const { ticket, config, key, props } = issue;
  const epic = props.epics.find((e) => e.id === ticket.epic);
  const trail: [string, string][] = [
    [`/p/${key}`, config.project.name],
    ...(epic ? [[`/t/${epic.id}`, epic.title] as [string, string]] : []),
    ...(ticket.parent ? [[`/t/${ticket.parent}`, ticket.parent] as [string, string]] : []),
  ];
  return (
    <>
      <Breadcrumb className="mb-4">
        <BreadcrumbList>
          {trail.map(([href, label]) => (
            <Fragment key={href}>
              <BreadcrumbItem><BreadcrumbLink asChild><Link href={href}>{label}</Link></BreadcrumbLink></BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem><BreadcrumbPage>{ticket.id}</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <IssueBody issue={issue} />
    </>
  );
}
