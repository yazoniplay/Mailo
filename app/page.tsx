"use client";

import { useMemo, useState } from "react";
import {
  Archive, ArrowDown, ArrowUpRight, Bell, Bookmark, Check, ChevronDown,
  ChevronLeft, ChevronRight, CircleHelp, Clock3, Inbox, Mail, Menu,
  MoreHorizontal, Plus, Search, Send, Settings2, ShieldCheck, Sparkles,
  Star, Tag, Trash2, WandSparkles
} from "lucide-react";

type Category = "All mail" | "Important" | "Needs reply" | "Updates";
type Message = {
  id: number;
  sender: string;
  initials: string;
  email: string;
  subject: string;
  preview: string;
  time: string;
  category: Exclude<Category, "All mail">;
  unread?: boolean;
  starred?: boolean;
  color: string;
};

const messages: Message[] = [
  { id: 1, sender: "Olivia Chen", initials: "OC", email: "olivia@northstar.studio", subject: "Re: Q1 partnership proposal", preview: "Thanks for sending this over. I reviewed the proposal and have two questions before we move forward…", time: "10:42 AM", category: "Important", unread: true, starred: true, color: "bg-[#E8E9F7] text-[#555A9A]" },
  { id: 2, sender: "Daniel from Finance", initials: "DF", email: "daniel@company.co", subject: "Invoice #2048 is ready for review", preview: "The updated invoice is attached. Could you confirm the billing details by Thursday?", time: "9:18 AM", category: "Needs reply", unread: true, color: "bg-[#F7EBDD] text-[#9A6738]" },
  { id: 3, sender: "Maya Patel", initials: "MP", email: "maya@designcollective.com", subject: "Design handoff — final assets", preview: "Everything is now in the shared folder. I've included the final exports and a short handoff note…", time: "Yesterday", category: "Updates", color: "bg-[#E5F0E9] text-[#47785B]" },
  { id: 4, sender: "Notion", initials: "N", email: "team@notion.so", subject: "Your weekly workspace digest", preview: "Here's what changed across your workspace this week, including pages and projects you follow.", time: "Yesterday", category: "Updates", color: "bg-[#ECEDEB] text-[#555B58]" },
  { id: 5, sender: "Ethan Brooks", initials: "EB", email: "ethan@fieldnotes.io", subject: "Can we move tomorrow's call?", preview: "Something came up on my end. Would Friday at the same time work for you instead?", time: "Tue", category: "Needs reply", color: "bg-[#F3E8ED] text-[#945A76]" },
  { id: 6, sender: "Linear", initials: "L", email: "updates@linear.app", subject: "Your November product roundup", preview: "A few improvements landed this month. Here's a quick look at what's new in Linear.", time: "Tue", category: "Updates", color: "bg-[#E9E8F4] text-[#68618D]" }
];

const navItems = [
  { label: "All mail", icon: Inbox, count: "24" },
  { label: "Important", icon: Star, count: "3" },
  { label: "Needs reply", icon: Send, count: "5" },
  { label: "Updates", icon: Tag, count: "16" }
] as const;

export default function Home() {
  const [active, setActive] = useState<Category>("All mail");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number>(1);
  const [menuOpen, setMenuOpen] = useState(false);

  const filtered = useMemo(() => messages.filter((message) => {
    const matchesCategory = active === "All mail" || message.category === active;
    const search = query.trim().toLowerCase();
    const matchesSearch = !search || [message.sender, message.subject, message.preview, message.email].some((value) => value.toLowerCase().includes(search));
    return matchesCategory && matchesSearch;
  }), [active, query]);

  const current = messages.find((message) => message.id === selected) ?? messages[0];

  return (
    <main className="min-h-screen bg-canvas p-3 text-ink sm:p-5 lg:p-7">
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[1500px] overflow-hidden rounded-[26px] border border-[#e9ede8] bg-white shadow-panel">
        <aside className="hidden w-[228px] shrink-0 flex-col border-r border-line bg-[#FCFDFB] p-5 md:flex">
          <div className="mb-9 flex items-center gap-2.5 px-1">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white"><Mail size={19} strokeWidth={2.2} /></div>
            <span className="text-[21px] font-semibold tracking-[-0.8px]">mailo<span className="text-accent">.</span></span>
          </div>
          <button className="mb-7 flex h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#216957]">
            <Plus size={16} /> Compose
          </button>
          <p className="mb-3 px-2 text-[10px] font-bold uppercase tracking-[1.4px] text-[#9AA39D]">Workspace</p>
          <nav className="space-y-1">
            {navItems.map(({ label, icon: Icon, count }) => (
              <button key={label} onClick={() => setActive(label)} className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[13px] transition ${active === label ? "bg-accent-soft font-semibold text-accent" : "text-[#65716B] hover:bg-[#F3F6F2]"}`}>
                <span className="flex items-center gap-3"><Icon size={16} strokeWidth={1.8} />{label}</span>
                <span className={`text-[11px] ${active === label ? "text-accent" : "text-[#9AA39D]"}`}>{count}</span>
              </button>
            ))}
          </nav>
          <div className="my-7 border-t border-line" />
          <p className="mb-3 px-2 text-[10px] font-bold uppercase tracking-[1.4px] text-[#9AA39D]">Personal</p>
          <button className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-[#65716B] hover:bg-[#F3F6F2]"><Bookmark size={16} /> Saved</button>
          <button className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-[#65716B] hover:bg-[#F3F6F2]"><Archive size={16} /> Archive</button>
          <div className="mt-auto rounded-2xl border border-[#E5EEE8] bg-[#F6FAF7] p-3.5">
            <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-[#315D4D]"><ShieldCheck size={15} /> Privacy first</div>
            <p className="text-[11px] leading-[1.6] text-[#7C8D83]">Your inbox stays yours. You control what Mailo can access and do.</p>
          </div>
          <button className="mt-4 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-[#65716B] hover:bg-[#F3F6F2]"><Settings2 size={16} /> Settings</button>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-[72px] items-center justify-between border-b border-line px-5 sm:px-7">
            <div className="flex items-center gap-3">
              <button className="rounded-lg p-2 text-[#6F7A74] hover:bg-[#F3F6F2] md:hidden"><Menu size={19} /></button>
              <div><p className="text-[17px] font-semibold tracking-[-0.4px]">Inbox</p><p className="mt-0.5 text-[11px] text-[#99A29C]">A little more clarity, every day.</p></div>
            </div>
            <div className="flex items-center gap-2">
              <button aria-label="Help" className="hidden rounded-full p-2 text-[#89948D] hover:bg-[#F3F6F2] sm:block"><CircleHelp size={17} /></button>
              <button aria-label="Notifications" className="relative rounded-full p-2 text-[#89948D] hover:bg-[#F3F6F2]"><Bell size={17} /><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#D68A62]" /></button>
              <div className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F0EB] text-[11px] font-semibold text-[#47715C]">YZ</div>
            </div>
          </header>

          <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
            <section className="flex min-w-0 flex-1 flex-col border-r border-line">
              <div className="border-b border-line px-5 pb-4 pt-5 sm:px-7">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div><h1 className="text-[22px] font-semibold tracking-[-0.8px]">Good afternoon.</h1><p className="mt-1 text-[12px] text-[#929D96]">Here&apos;s what deserves your attention.</p></div>
                  <button className="flex items-center gap-2 rounded-xl border border-[#E4EAE4] px-3 py-2 text-[11px] font-medium text-[#68756D] hover:bg-[#F8FAF7]"><Clock3 size={14} /> Last 7 days <ChevronDown size={13} /></button>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl border border-[#E9EEE9] bg-[#FBFCFA] p-3 sm:p-3.5"><div className="mb-2 flex items-center gap-1.5 text-[10px] text-[#849088]"><Star size={12} /> Important</div><p className="text-[22px] font-semibold tracking-[-1px]">03</p><p className="mt-0.5 text-[10px] text-[#A0A9A2]">Needs attention</p></div>
                  <div className="rounded-2xl border border-[#E9EEE9] bg-[#FBFCFA] p-3 sm:p-3.5"><div className="mb-2 flex items-center gap-1.5 text-[10px] text-[#849088]"><Send size={12} /> Replies</div><p className="text-[22px] font-semibold tracking-[-1px]">05</p><p className="mt-0.5 text-[10px] text-[#A0A9A2]">Awaiting your reply</p></div>
                  <div className="rounded-2xl border border-[#E9EEE9] bg-[#FBFCFA] p-3 sm:p-3.5"><div className="mb-2 flex items-center gap-1.5 text-[10px] text-[#849088]"><WandSparkles size={12} /> Sorted</div><p className="text-[22px] font-semibold tracking-[-1px]">16</p><p className="mt-0.5 text-[10px] text-[#A0A9A2]">Updates grouped</p></div>
                </div>
              </div>

              <div className="flex items-center gap-3 border-b border-line px-5 py-3.5 sm:px-7">
                <div className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-[#F5F7F4] px-3.5">
                  <Search size={15} className="shrink-0 text-[#9AA49D]" />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search emails..." className="w-full bg-transparent text-[12px] text-ink outline-none placeholder:text-[#A5ADA7]" />
                  <span className="hidden rounded border border-[#E0E6E0] px-1.5 py-0.5 text-[9px] text-[#9AA49D] sm:block">⌘ K</span>
                </div>
                <button aria-label="Filter" className="rounded-xl border border-[#E5EAE5] p-2.5 text-[#849088] hover:bg-[#F8FAF7]"><Settings2 size={15} /></button>
              </div>

              <div className="flex items-center justify-between px-5 pb-2 pt-4 sm:px-7">
                <div className="flex items-center gap-1.5">
                  {(["All mail", "Important", "Needs reply", "Updates"] as Category[]).map((item) => <button key={item} onClick={() => setActive(item)} className={`rounded-lg px-2.5 py-1.5 text-[10px] transition sm:text-[11px] ${active === item ? "bg-[#EAF3EE] font-semibold text-[#39745C]" : "text-[#8D9890] hover:bg-[#F5F7F4]"}`}>{item}</button>)}
                </div>
                <button className="hidden items-center gap-1 text-[10px] text-[#89958D] sm:flex">Newest first <ArrowDown size={12} /></button>
              </div>

              <div className="mail-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-5 sm:px-5">
                {filtered.map((message) => (
                  <button key={message.id} onClick={() => setSelected(message.id)} className={`group flex w-full gap-3 rounded-2xl border-b border-[#F0F2EF] px-3 py-4 text-left transition hover:bg-[#FAFBF9] ${selected === message.id ? "bg-[#F6FAF7]" : "bg-white"}`}>
                    <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${message.color}`}>{message.initials}</div>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-center justify-between gap-3"><span className={`truncate text-[12px] ${message.unread ? "font-semibold text-[#26352E]" : "font-medium text-[#647068]"}`}>{message.sender}</span><span className="shrink-0 text-[10px] text-[#A0A9A2]">{message.time}</span></div>
                      <p className={`mb-1 truncate text-[12px] ${message.unread ? "font-semibold text-[#34443B]" : "text-[#68756D]"}`}>{message.subject}</p>
                      <p className="truncate text-[11px] text-[#9AA49D]">{message.preview}</p>
                      <div className="mt-2 flex items-center gap-2"><span className="rounded-md bg-[#F2F5F1] px-2 py-0.5 text-[9px] text-[#829087]">{message.category}</span>{message.starred && <Star size={11} className="fill-[#D6A75C] text-[#D6A75C]" />}</div>
                    </div>
                    {message.unread && <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
                  </button>
                ))}
                {filtered.length === 0 && <div className="py-16 text-center text-[12px] text-[#98A29B]">No emails match your search.</div>}
              </div>
            </section>

            <aside className="hidden w-[340px] shrink-0 flex-col bg-[#FDFEFC] xl:flex">
              <div className="flex h-[57px] items-center justify-between border-b border-line px-5"><span className="text-[11px] font-semibold text-[#77837B]">Email preview</span><button aria-label="More options" className="rounded-lg p-1.5 text-[#9AA49D] hover:bg-[#F1F4F0]"><MoreHorizontal size={17} /></button></div>
              <div className="mail-scroll flex-1 overflow-y-auto p-5">
                <div className="mb-4 flex items-center gap-2"><span className="rounded-md bg-[#EAF3EE] px-2 py-1 text-[9px] font-semibold text-[#39745C]">{current.category}</span>{current.unread && <span className="rounded-md bg-[#FBF0E7] px-2 py-1 text-[9px] font-semibold text-[#A36B42]">Unread</span>}</div>
                <h2 className="mb-4 text-[17px] font-semibold leading-[1.35] tracking-[-0.5px]">{current.subject}</h2>
                <div className="mb-5 flex items-center gap-2.5 border-b border-line pb-5">
                  <div className={`flex h-9 w-9 items-center justify-center rounded-full text-[10px] font-semibold ${current.color}`}>{current.initials}</div>
                  <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold">{current.sender}</p><p className="truncate text-[10px] text-[#9AA49D]">{current.email}</p></div>
                  <span className="text-[9px] text-[#A2AAA4]">{current.time}</span>
                </div>
                <p className="text-[12px] leading-[1.9] text-[#68756D]">Hi there,</p>
                <p className="mt-3 text-[12px] leading-[1.9] text-[#68756D]">{current.preview}</p>
                <p className="mt-3 text-[12px] leading-[1.9] text-[#68756D]">Let me know what you think when you have a moment.</p>
                <p className="mt-5 text-[12px] leading-[1.9] text-[#68756D]">Best,<br />{current.sender.split(" ")[0]}</p>
                <div className="my-6 rounded-2xl border border-[#E3EDE6] bg-[#F4F9F5] p-3.5">
                  <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold text-[#39745C]"><Sparkles size={14} /> Mailo insight</div>
                  <p className="text-[11px] leading-[1.7] text-[#71877A]">This message is categorized as <strong>{current.category.toLowerCase()}</strong>. AI insights will appear here after you connect an inbox.</p>
                </div>
                <div className="flex gap-2"><button className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent py-2.5 text-[11px] font-semibold text-white hover:bg-[#216957]"><ArrowUpRight size={14} /> Reply</button><button className="rounded-xl border border-[#E3E9E3] px-3 text-[#7F8B83] hover:bg-[#F4F7F3]"><Archive size={15} /></button><button className="rounded-xl border border-[#E3E9E3] px-3 text-[#7F8B83] hover:bg-[#F4F7F3]"><Trash2 size={15} /></button></div>
              </div>
            </aside>
          </div>
        </section>
      </div>
      <div className="mx-auto mt-3 flex max-w-[1500px] items-center justify-between px-1 text-[10px] text-[#A0AAA2]"><span>Mailo is in early development · Sample inbox data</span><span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-[#78A88A]" /> All systems operational</span></div>
    </main>
  );
}
