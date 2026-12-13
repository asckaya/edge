import {
	Ban,
	Cloud,
	Code,
	Gem,
	Globe,
	HardDrive,
	Layers,
	Network,
	Radio,
	Shuffle,
	Sparkles,
	Tv,
	Zap,
} from "lucide-react";
import type { ComponentType } from "react";
import type { ConfigMode } from "../../core/src/types";

export interface FlowItem {
	name: string;
	icon: ComponentType<{ className?: string }>;
	color: string;
	tag?: string;
}

export interface FlowStep {
	title: string;
	items: FlowItem[];
}

export type Lang = "zh" | "en";
export type Mode = ConfigMode;
export interface FlowData {
	title: string;
	desc: string;
	steps: FlowStep[];
}

const RED = "text-danger bg-danger/5";
const GREEN = "text-ok bg-ok/5";
const BLUE = "text-link bg-link/5";
const VIOLET = "text-violet bg-violet/5";
const AMBER = "text-warn bg-warn/5";

const input: FlowStep["items"] = [
	{ name: "DNS", icon: Network, color: BLUE },
	{ name: "TCP / UDP", icon: Shuffle, color: VIOLET },
];

const exits = (extra: FlowItem[]): FlowStep => ({ title: "3. Outbounds", items: extra });

export const FLOW_DATA: Record<Mode, Record<Lang, FlowData>> = {
	solo: {
		zh: {
			title: "极简：一个出口",
			desc: "没有场景分组。国内/私有/BT 直连，广告拦截，锁区站点走对应地区节点，其余全部走代理。",
			steps: [
				{ title: "1. 流量入口", items: input },
				{
					title: "2. 规则",
					items: [
						{ name: "国内 / 私有 / BT / NTP", icon: HardDrive, color: GREEN, tag: "DIRECT" },
						{ name: "广告与跟踪", icon: Ban, color: RED, tag: "REJECT" },
						{ name: "锁区站点（DMM/巴哈/BBC）", icon: Tv, color: AMBER, tag: "REGION" },
						{ name: "其余全部", icon: Globe, color: VIOLET, tag: "PROXY" },
					],
				},
				exits([
					{ name: "DIRECT", icon: HardDrive, color: GREEN },
					{ name: "🚀 节点选择", icon: Globe, color: VIOLET },
				]),
			],
		},
		en: {
			title: "Solo — single exit",
			desc: "No scenario groups. CN/private/BT direct, ads blocked, region-locked sites use their regional node, everything else proxied.",
			steps: [
				{ title: "1. Input", items: input },
				{
					title: "2. Rules",
					items: [
						{ name: "CN / private / BT / NTP", icon: HardDrive, color: GREEN, tag: "DIRECT" },
						{ name: "Ads & tracking", icon: Ban, color: RED, tag: "REJECT" },
						{ name: "Region-locked sites", icon: Tv, color: AMBER, tag: "REGION" },
						{ name: "Everything else", icon: Globe, color: VIOLET, tag: "PROXY" },
					],
				},
				exits([
					{ name: "DIRECT", icon: HardDrive, color: GREEN },
					{ name: "🚀 Proxy Select", icon: Globe, color: VIOLET },
				]),
			],
		},
	},
	category: {
		zh: {
			title: "分类：27 个聚合场景组",
			desc: "按用途归组（AI、流媒体、开发、金融…），每组在客户端独立可选；地区组自动并入锁区规则。",
			steps: [
				{ title: "1. 流量入口", items: input },
				{
					title: "2. 规则",
					items: [
						{ name: "国内 / 私有 / 广告 / BT", icon: HardDrive, color: GREEN, tag: "CORE" },
						{ name: "AI / 媒体 / 开发 / 社交…", icon: Layers, color: BLUE, tag: "CATEGORY" },
						{ name: "锁区站点", icon: Tv, color: AMBER, tag: "REGION" },
						{ name: "其余全部", icon: Globe, color: VIOLET, tag: "FINAL" },
					],
				},
				exits([
					{ name: "🐟 漏网之鱼", icon: Globe, color: VIOLET },
					{ name: "27 个场景组", icon: Layers, color: BLUE },
					{ name: "地区节点组", icon: Radio, color: AMBER },
				]),
			],
		},
		en: {
			title: "Category — 27 aggregated groups",
			desc: "Grouped by purpose (AI, media, dev, finance…), each selectable in the client; regional groups feed the locked-site rules.",
			steps: [
				{ title: "1. Input", items: input },
				{
					title: "2. Rules",
					items: [
						{ name: "CN / private / ads / BT", icon: HardDrive, color: GREEN, tag: "CORE" },
						{ name: "AI / media / dev / social…", icon: Layers, color: BLUE, tag: "CATEGORY" },
						{ name: "Region-locked sites", icon: Tv, color: AMBER, tag: "REGION" },
						{ name: "Everything else", icon: Globe, color: VIOLET, tag: "FINAL" },
					],
				},
				exits([
					{ name: "🐟 Catch-all", icon: Globe, color: VIOLET },
					{ name: "27 scenario groups", icon: Layers, color: BLUE },
					{ name: "Regional groups", icon: Radio, color: AMBER },
				]),
			],
		},
	},
	granular: {
		zh: {
			title: "逐项：每个服务一个组",
			desc: "在分类的基础上继续拆分（OpenAI、Netflix、GitHub…），适合给单个服务钉死出口。",
			steps: [
				{ title: "1. 流量入口", items: input },
				{
					title: "2. 规则",
					items: [
						{ name: "国内 / 私有 / 广告 / BT", icon: HardDrive, color: GREEN, tag: "CORE" },
						{ name: "逐服务规则集", icon: Code, color: BLUE, tag: "SERVICE" },
						{ name: "锁区站点", icon: Tv, color: AMBER, tag: "REGION" },
						{ name: "其余全部", icon: Globe, color: VIOLET, tag: "FINAL" },
					],
				},
				exits([
					{ name: "OpenAI / Netflix / GitHub…", icon: Sparkles, color: BLUE },
					{ name: "🐟 漏网之鱼", icon: Globe, color: VIOLET },
					{ name: "地区节点组", icon: Radio, color: AMBER },
				]),
			],
		},
		en: {
			title: "Granular — one group per service",
			desc: "Splits every category into services (OpenAI, Netflix, GitHub…) so you can pin a specific node per service.",
			steps: [
				{ title: "1. Input", items: input },
				{
					title: "2. Rules",
					items: [
						{ name: "CN / private / ads / BT", icon: HardDrive, color: GREEN, tag: "CORE" },
						{ name: "Per-service rule sets", icon: Code, color: BLUE, tag: "SERVICE" },
						{ name: "Region-locked sites", icon: Tv, color: AMBER, tag: "REGION" },
						{ name: "Everything else", icon: Globe, color: VIOLET, tag: "FINAL" },
					],
				},
				exits([
					{ name: "OpenAI / Netflix / GitHub…", icon: Gem, color: BLUE },
					{ name: "🐟 Catch-all", icon: Cloud, color: VIOLET },
					{ name: "Regional groups", icon: Zap, color: AMBER },
				]),
			],
		},
	},
};
