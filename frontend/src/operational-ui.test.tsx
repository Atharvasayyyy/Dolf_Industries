import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import Quality from "./features/quality/page";
import Production from "./features/production/page";
import { WorkspaceSummary } from "./components/workspace-summary";

const mocks = vi.hoisted(() => ({ api: vi.fn(), send: vi.fn() }));
vi.mock("./lib/api", () => ({ api: mocks.api, allRows: async()=>[], send: mocks.send }));
vi.mock("./hooks/usePermissions", () => ({usePermissions:()=>({can:()=>true})}));
const clients: QueryClient[] = [];
function productionApi(fixture:(path:string)=>Promise<unknown>) {
  mocks.api.mockImplementation(async(path:string)=>{
    const result=await fixture(path.includes('/updates?')?path:path.split('?')[0]);
    if(Array.isArray(result)) {
      const summary={not_taken_up:0,planned:0,in_production:0,completed:0};
      for(const row of result)if(row.status in summary)summary[row.status as keyof typeof summary]++;
      return {items:result,total:result.length,page:1,page_size:20,summary};
    }
    if(result && typeof result==='object' && 'tags' in result)return {items:result.tags,total:Array.isArray(result.tags)?result.tags.length:0,page:1,page_size:20};
    return result;
  });
}
function open(page: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <QueryClientProvider client={client}>{page}</QueryClientProvider>
    </MemoryRouter>,
  );
}
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  vi.resetAllMocks();
});

test('production history consumes server pagination and loads the next page', async () => {
  productionApi(async (path: string) => {
    if (path === '/production/jobs') return [{job_id:'job-1',job_number:'HISTORY-1',status:'planned'}];
    if (path.startsWith('/jobs?')) return {items:[]};
    if (path === '/production/jobs/job-1/tags') return {tags:[{id:'tag-1',tag_number:'TAG/1',quantity:1}]};
    if (path.includes('/updates?')) return {items:[{id:path,update_date:'2026-12-02',current_status:'started',progress_note:path.includes('page=2')?'Second page note':'First page note'}],total:11,page_size:10};
    if (path.endsWith('/plan')) return null;
    return [];
  });
  open(<Production />);
  fireEvent.click(await screen.findByRole('button',{name:/HISTORY-1/}));
  fireEvent.click(await screen.findByRole('button',{name:/TAG\/1/}));
  expect(await screen.findByText('First page note')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Next'}));
  expect(await screen.findByText('Second page note')).toBeInTheDocument();
  expect(mocks.api).toHaveBeenCalledWith('/production/tags/tag-1/updates?page=2&page_size=10');
});

test('loaded production plans save only input fields and retain explicit zero days', async () => {
  productionApi(async (path: string) => {
    if (path === '/production/jobs') return [{job_id:'job-1',job_number:'PLAN-1',status:'planned'}];
    if (path.startsWith('/jobs?')) return {items:[]};
    if (path === '/production/jobs/job-1/tags') return {tags:[{id:'tag-1',tag_number:'TAG/1',quantity:1}]};
    if (path.includes('/updates?')) return {items:[],total:0,page_size:10};
    if (path.endsWith('/plan')) return {id:'server-id',job_tag_id:'tag-1',created_at:'2026-12-01',updated_at:'2026-12-01',drawing_available:true,all_materials_available:false,material_remarks:'Existing',manufacturing_days:0,status:'planned'};
    return [];
  });
  mocks.send.mockResolvedValue({});
  open(<Production />);
  fireEvent.click(await screen.findByRole('button',{name:/PLAN-1/}));
  fireEvent.click(await screen.findByRole('button',{name:/TAG\/1/}));
  await screen.findByDisplayValue('Existing');
  fireEvent.click(screen.getByRole('button',{name:'Save plan'}));
  await waitFor(() => expect(mocks.send).toHaveBeenCalled());
  const body = mocks.send.mock.calls[0][2];
  expect(body).toMatchObject({manufacturing_days:0,status:'planned',drawing_available:true});
  for (const key of ['id','job_tag_id','created_at','updated_at']) expect(body).not.toHaveProperty(key);
});

test("shared summaries retain filtering and expose selection without fabricated loading values", () => {
  const select = vi.fn();
  const items = [
    {
      label: "Planned",
      value: 4,
      selected: true,
      onSelect: select,
      note: "View production jobs",
    },
  ];
  const view = render(
    <WorkspaceSummary label="Production summary" items={items} loading />,
  );
  const button = screen.getByRole("button");
  expect(button).toBeDisabled();
  expect(button).toHaveTextContent("—");
  expect(button).not.toHaveTextContent("4");
  view.rerender(<WorkspaceSummary label="Production summary" items={items} />);
  expect(button).toHaveAttribute("aria-pressed", "true");
  expect(button).toHaveTextContent("4");
  fireEvent.click(button);
  expect(select).toHaveBeenCalledOnce();
});

test("Quality distinguishes pending data, connection failure, retry and a real empty result", async () => {
  mocks.api.mockImplementation(() => new Promise(() => {}));
  const view = open(<Quality />);
  expect(
    screen.getByRole("status", { name: "Loading quality records" }),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("region", { name: "Quality summary" })).queryByText(
      "0",
    ),
  ).toBeNull();
  view.unmount();
  mocks.api.mockRejectedValue(new Error("Quality connection unavailable"));
  open(<Quality />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Quality connection unavailable",
  );
  expect(
    screen.queryByText("No job tags available for inspection."),
  ).toBeNull();
  mocks.api.mockResolvedValue([]);
  fireEvent.click(
    screen.getByRole("button", { name: "Retry quality records" }),
  );
  expect(
    await screen.findByText("No job tags available for inspection."),
  ).toBeInTheDocument();
  expect(
    within(
      screen.getByRole("region", { name: "Quality summary" }),
    ).getAllByText("0"),
  ).toHaveLength(5);
  expect(mocks.send).not.toHaveBeenCalled();
});

test("production cards filter the existing planning board and job selection preserves the read workflow", async () => {
  productionApi(async (path: string) => {
    if (path === "/production/jobs")
      return [
        {
          job_id: "job-1", job_number: "DOLF-001", customer_name: "Client A",
          status: "in_production",
          current_stage: "Welding",
          material_consumed: "4 kg",
          days_since_started: 2,
        },
      ];
    if (path === "/jobs?page_size=100")
      return {
        items: [
          { id: "job-1", job_number: "DOLF-001", customer_name: "Client A" },
        ],
      };
    if (path === "/production/jobs/job-1/tags") return { tags: [] };
    return [];
  });
  open(<Production />);
  await screen.findByRole("button", { name: /DOLF-001/ });
  const summary = screen.getByRole("region", { name: "Production summary" });
  fireEvent.click(within(summary).getByRole("button", { name: /Planned/ }));
  expect(
    screen.getByRole("combobox", { name: "Production board status" }),
  ).toHaveValue("planned");
  expect(screen.queryByRole("button", { name: /DOLF-001/ })).toBeNull();
  fireEvent.click(
    within(summary).getByRole("button", { name: /In production/ }),
  );
  expect(
    screen.getByRole("combobox", { name: "Production board status" }),
  ).toHaveValue("in_production");
  fireEvent.click(screen.getByRole("button", { name: /DOLF-001/ }));
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith("/production/jobs/job-1/tags?page=1"));
  expect(await screen.findByText("No equipment tags")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /DOLF-001/ })).toHaveAttribute("aria-pressed", "true");
  expect(mocks.send).not.toHaveBeenCalled();
});


test('Quality shows the saved inspection and clearance without reselecting the tag and prevents duplicate saves',async()=>{
 const initial={job:{id:'quality-job',job_number:'DOLF-QA',customer_name:'Customer'},tag:{id:'quality-tag',tag_number:'TAG-QA'},inspections:[],clearance:null};
 const inspection={id:'inspection-1',job_tag_id:'quality-tag',inspection_type:'final',call_raised_date:'2026-12-03',call_done_date:'2026-12-03',result:'passed',inspected_by:'QA Operator',remarks:''};
 const cleared={job_tag_id:'quality-tag',cleared:true,cleared_at:'2026-12-03T10:00:00Z'};
 let row:unknown=initial;let finish:(value:unknown)=>void=()=>{};
 mocks.api.mockImplementation(async(path:string)=>path.startsWith('/quality/jobs')?{items:[row],total:1,page:1,page_size:20,summary:{}}:{items:[],total:0,page:1,page_size:20});
 mocks.send.mockImplementation((path:string)=>path.endsWith('/clearance')?(row={...initial,inspections:[inspection],clearance:cleared},Promise.resolve(cleared)):new Promise(resolve=>{finish=resolve;}));
 open(<Quality/>);fireEvent.click(await screen.findByRole('button',{name:/DOLF-QA/}));
 fireEvent.change(screen.getByLabelText('Inspection type *'),{target:{value:'final'}});fireEvent.change(screen.getByLabelText('Call completed date'),{target:{value:'2026-12-03'}});fireEvent.change(screen.getByLabelText('Result'),{target:{value:'passed'}});
 fireEvent.click(screen.getByRole('button',{name:'Save inspection'}));expect(screen.getByRole('button',{name:'Saving...'})).toBeDisabled();expect(mocks.send).toHaveBeenCalledOnce();
 row={...initial,inspections:[inspection]};finish(inspection);
 expect(await screen.findByText('QA Operator')).toBeInTheDocument();await waitFor(()=>expect(screen.getByRole('button',{name:'Approve final clearance'})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:'Approve final clearance'}));expect(await screen.findByText(/Cleared on/)).toBeInTheDocument();
});
