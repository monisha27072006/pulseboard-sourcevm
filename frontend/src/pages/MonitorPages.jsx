import { useEffect, useState } from 'react';
import {
  Activity, AlertTriangle, AppWindow, ArrowRight, ArrowUpRight, Bell, Bot, BrainCircuit, CheckCircle2,
  ChevronDown, CircleDollarSign, CircleCheck, Clock3, Coins, Database, FileText, Filter, Gauge, Globe,
  Info, ListFilter, MessageSquareText, Search, ShieldCheck, Sparkles, Target,
  RotateCw, Timer, TrendingUp, TriangleAlert, UserRound, Wallet, Wrench, Zap, X
} from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList,
  Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import api from '../api/client';

const MODEL_COLORS = ['#3B82F6', '#8B5CF6', '#14B8A6', '#F59E0B', '#EF4444'];

const kpis = [
  { id: 'totalCalls', label: 'Total LLM Calls', value: '8,432', delta: '+12.8%', trend: 'up', meta: 'vs last 30d' },
  { id: 'successRate', label: 'Success Rate', value: '96.4%', delta: '+1.6%', trend: 'up', meta: 'healthy' },
  { id: 'averageLatency', label: 'Average Latency', value: '842 ms', delta: '-9.1%', trend: 'down', meta: 'P95 1.8s' },
  { id: 'totalSpend', label: 'Total Spend', value: '$124.56', delta: '+6.4%', trend: 'up', meta: 'this month' },
  { id: 'totalErrors', label: 'Total Errors', value: '312', delta: '-14.2%', trend: 'down', meta: 'past 7 days' },
  { id: 'openAlerts', label: 'Open Alerts', value: '7', delta: '+2', trend: 'up', meta: '2 critical' },
];

const explanations = {
  totalCalls: {
    title: 'Total LLM Calls',
    what: 'Total LLM Calls shows how many times your application sent a request to an AI/LLM model during the selected time period.',
    calculation: 'Each unique request sent to an AI model is counted once.',
    data: ['Request logs', 'Timestamp', 'Model', 'Request status'],
    why: 'It helps you understand how frequently your AI application is being used and identify sudden increases or decreases in usage.',
    example: '10 user requests → 10 LLM calls',
    result: '8,432 calls',
    resultNote: 'Recorded during the selected period.',
    pipeline: ['Collect logs', 'Filter time period', 'Count requests', 'Generate metric'],
  },
  successRate: {
    title: 'Success Rate',
    what: 'The percentage of AI requests that completed successfully and returned a usable response.',
    calculation: 'Successful Calls ÷ Total Calls × 100',
    data: ['Request status', 'Request logs', 'Time period', 'Environment'],
    why: 'A consistently high success rate helps show that models and connected services are reliably serving your users.',
    example: '9,640 successful calls ÷ 10,000 calls = 96.4%',
    result: '96.4%',
    resultNote: 'Successful calls during the selected period.',
    pipeline: ['Collect call statuses', 'Filter time period', 'Count successes', 'Calculate percentage'],
  },
  averageLatency: {
    title: 'Average Latency',
    what: 'The average elapsed time between sending an LLM request and receiving its response.',
    calculation: 'Sum of request durations ÷ Number of completed requests',
    data: ['Request start time', 'Response time', 'Request status', 'Model'],
    why: 'Latency affects how responsive your AI features feel to users. Compare it with percentiles to detect slow outliers.',
    example: 'Request sent → AI processing → Response received',
    result: '842 ms',
    resultNote: 'Average response time during the selected period.',
    pipeline: ['Collect timestamps', 'Pair request and response', 'Measure durations', 'Calculate average'],
  },
  totalSpend: {
    title: 'Total Spend',
    what: 'An estimate of the amount spent on LLM usage during the selected time period.',
    calculation: 'Input token cost + Output token cost, using configured model pricing',
    data: ['Input tokens', 'Output tokens', 'Model pricing', 'Request timestamp'],
    why: 'Cost tracking helps you understand usage trends, compare providers, and spot unexpected spend increases.',
    example: 'Input tokens + Output tokens → Model pricing → Total cost',
    result: '$124.56',
    resultNote: 'Estimated model usage cost for the selected period.',
    pipeline: ['Collect token usage', 'Match model pricing', 'Calculate request costs', 'Sum total spend'],
  },
  totalErrors: {
    title: 'Total Errors',
    what: 'The number of LLM requests that ended in an error, timeout, or other unsuccessful state.',
    calculation: 'Count of failed, timed-out, or rate-limited requests',
    data: ['Request status', 'Error logs', 'Timestamp', 'Model'],
    why: 'Error counts help you spot reliability issues and investigate affected calls before they impact more users.',
    example: 'Failed calls + timed-out calls + rate-limited calls',
    result: '312 errors',
    resultNote: 'Errors recorded during the selected period.',
    pipeline: ['Collect call statuses', 'Filter time period', 'Select unsuccessful calls', 'Count errors'],
  },
  openAlerts: {
    title: 'Open Alerts',
    what: 'The number of monitoring alerts that currently need attention and have not been resolved.',
    calculation: 'Count of alerts whose status is Active or Acknowledged',
    data: ['Alert status', 'Severity', 'Detection time', 'Alert rules'],
    why: 'A quick view of active operational conditions helps your team prioritize incidents and monitor recovery.',
    example: 'Active alerts + acknowledged alerts = open alerts',
    result: '7 alerts',
    resultNote: 'Alerts still open across monitored environments.',
    pipeline: ['Collect alert events', 'Check alert status', 'Exclude resolved alerts', 'Count open alerts'],
  },
  callsTrend: {
    title: 'Calls & Failures Trend',
    what: 'A time-series view of request volume, successful calls, and failures.',
    calculation: 'Call events are grouped into time buckets and separated by request status.',
    data: ['Timestamp', 'Request status', 'Request ID', 'Selected time range'],
    why: 'Comparing volume and failures over time helps reveal traffic changes and reliability regressions.',
    example: 'Calls per time bucket, split into successful and failed requests.',
    result: 'Traffic trend',
    resultNote: 'Grouped by date across the selected period.',
    pipeline: ['Collect request logs', 'Group by time', 'Split by status', 'Plot call counts'],
  },
  quickView: {
    title: 'Quick Insights',
    what: 'A short summary of notable changes and patterns found in the monitoring data.',
    calculation: 'Insights compare current measurements with configured thresholds and previous periods.',
    data: ['Metrics', 'Historical trends', 'Model breakdown', 'Alert thresholds'],
    why: 'A concise summary helps teams notice important changes without inspecting every chart.',
    example: 'Compare this period’s success rate with the previous period.',
    result: '4 insights',
    resultNote: 'Highlights for the currently selected dashboard period.',
    pipeline: ['Aggregate metrics', 'Compare baselines', 'Identify notable changes', 'Summarize findings'],
  },
  callsByModel: {
    title: 'Calls by Model',
    what: 'The share of LLM requests handled by each model during the selected period.',
    calculation: 'Calls for a model ÷ Calls across all models × 100',
    data: ['Model name', 'Request logs', 'Timestamp', 'Request ID'],
    why: 'Understanding model mix helps with workload routing, capacity planning, and provider comparisons.',
    example: '3,200 GPT-4o calls out of 8,432 total calls.',
    result: 'GPT-4o · 42%',
    resultNote: 'Largest share of calls in this sample.',
    pipeline: ['Collect model calls', 'Group by model', 'Calculate call share', 'Render distribution'],
  },
  costByModel: {
    title: 'Cost by Model',
    what: 'Estimated LLM usage spend broken down by model.',
    calculation: 'Sum of input and output token costs for each model.',
    data: ['Model name', 'Token usage', 'Model pricing', 'Request timestamp'],
    why: 'This breakdown helps identify the models contributing most to spend.',
    example: 'GPT-4o token usage × configured GPT-4o pricing.',
    result: '$24.10',
    resultNote: 'Highest model cost shown in this sample.',
    pipeline: ['Collect token usage', 'Apply model pricing', 'Group cost by model', 'Render comparison'],
  },
  errorRate: {
    title: 'Error Rate by Model',
    what: 'The percentage of calls to each model that ended unsuccessfully.',
    calculation: 'Failed Calls ÷ Total Calls × 100',
    data: ['Model name', 'Request status', 'Request logs', 'Timestamp'],
    why: 'Comparing error rates by model helps identify provider-specific reliability problems.',
    example: '12 failed Gemini calls ÷ 500 Gemini calls × 100.',
    result: 'By model',
    resultNote: 'Percentages are grouped by model.',
    pipeline: ['Collect model calls', 'Count failed requests', 'Divide by total per model', 'Compare error rates'],
  },
  callsPage: {
    title: 'LLM Call Trace',
    result: '8,432 calls',
    resultNote: 'Search · Filter · Inspect',
    includes: [
      { icon: FileText, label: 'Request' },
      { icon: UserRound, label: 'Session' },
      { icon: Bot, label: 'Model' },
      { icon: Globe, label: 'Provider' },
      { icon: MessageSquareText, label: 'Prompt' },
      { icon: CircleCheck, label: 'Status' },
      { icon: Timer, label: 'Latency' },
      { icon: Database, label: 'Tokens' },
      { icon: Wallet, label: 'Cost' },
    ],
  },
  sessionsPage: {
    title: 'Sessions',
    result: 'Full journey',
    resultNote: 'User → Model → Tools → Reply',
    includes: [
      { icon: UserRound, label: 'User' },
      { icon: Clock3, label: 'Timeline' },
      { icon: Bot, label: 'LLM calls' },
      { icon: Wrench, label: 'Tool calls' },
      { icon: Database, label: 'Tokens' },
      { icon: Wallet, label: 'Cost' },
      { icon: CircleCheck, label: 'Status' },
      { icon: Activity, label: 'Replay' },
    ],
  },
  toolsPage: {
    title: 'Tool Tracking',
    result: 'Tool activity',
    resultNote: 'Usage · Speed · Status',
    includes: [
      { icon: Wrench, label: 'Tool' },
      { icon: UserRound, label: 'Session' },
      { icon: Bot, label: 'LLM call' },
      { icon: FileText, label: 'Input' },
      { icon: MessageSquareText, label: 'Output' },
      { icon: Timer, label: 'Duration' },
      { icon: CircleCheck, label: 'Status' },
      { icon: TriangleAlert, label: 'Errors' },
    ],
  },
  analyticsPage: {
    title: 'Cost & Latency',
    result: '$124.56',
    resultNote: 'Spend and speed at a glance',
    includes: [
      { icon: Wallet, label: 'Total cost' },
      { icon: CircleDollarSign, label: 'Per model' },
      { icon: UserRound, label: 'Per user' },
      { icon: Timer, label: 'Avg latency' },
      { icon: Gauge, label: 'P50 · P95 · P99' },
      { icon: Activity, label: 'Trends' },
      { icon: TrendingUp, label: 'Spikes' },
      { icon: Sparkles, label: 'Insights' },
    ],
  },
  analysisPage: {
    title: 'AI Analysis',
    result: 'Root cause',
    resultNote: 'Signal → Cause → Fix',
    includes: [
      { icon: TriangleAlert, label: 'Error' },
      { icon: FileText, label: 'Request' },
      { icon: UserRound, label: 'Session' },
      { icon: BrainCircuit, label: 'Root cause' },
      { icon: Target, label: 'Confidence' },
      { icon: Sparkles, label: 'Suggestions' },
      { icon: Clock3, label: 'Timeline' },
      { icon: Zap, label: 'Recommended fix' },
    ],
  },
  comparePage: {
    title: 'Model Comparison',
    result: 'Best fit',
    resultNote: 'Quality × Speed × Cost',
    includes: [
      { icon: Bot, label: 'Models' },
      { icon: FileText, label: 'Prompts' },
      { icon: Target, label: 'Quality' },
      { icon: Timer, label: 'Latency' },
      { icon: Database, label: 'Tokens' },
      { icon: Wallet, label: 'Cost' },
      { icon: CircleCheck, label: 'Success rate' },
      { icon: Sparkles, label: 'Best match' },
    ],
  },
};

const explanationVisuals = {
  totalCalls: {
    flow: [
      { icon: UserRound, label: 'Users', value: '10', tone: 'violet' },
      { icon: AppWindow, label: 'App', tone: 'blue' },
      { icon: Bot, label: 'Model', value: '10', tone: 'purple' },
      { icon: MessageSquareText, label: 'Replies', tone: 'green' },
    ],
    formula: '10 requests = 10 calls',
  },
  successRate: {
    flow: [
      { icon: CircleCheck, label: 'Success', value: '964', tone: 'green' },
      { icon: Activity, label: 'Calls', value: '1k', tone: 'blue' },
    ],
    formula: 'Success ÷ Calls',
  },
  averageLatency: {
    flow: [
      { icon: ArrowUpRight, label: 'Request', tone: 'blue' },
      { icon: Timer, label: 'Wait', tone: 'amber' },
      { icon: MessageSquareText, label: 'Reply', tone: 'green' },
    ],
    formula: '842 ms average',
  },
  totalSpend: {
    flow: [
      { icon: FileText, label: 'Input', tone: 'blue' },
      { icon: MessageSquareText, label: 'Output', tone: 'purple' },
      { icon: Bot, label: 'Model', tone: 'violet' },
      { icon: Coins, label: 'Cost', tone: 'amber' },
    ],
    formula: 'Tokens × Pricing',
  },
  totalErrors: {
    flow: [
      { icon: Activity, label: 'Calls', value: '8.4k', tone: 'blue' },
      { icon: TriangleAlert, label: 'Errors', value: '312', tone: 'pink' },
    ],
    formula: 'Failed calls',
  },
  openAlerts: {
    flow: [
      { icon: Bell, label: 'Alerts', value: '7', tone: 'amber' },
      { icon: CircleCheck, label: 'Resolved', tone: 'green' },
    ],
    formula: 'Open only',
  },
  callsTrend: {
    flow: [
      { icon: Database, label: 'Calls', tone: 'blue' },
      { icon: Clock3, label: 'Timeline', tone: 'violet' },
      { icon: Activity, label: 'Trend', tone: 'green' },
    ],
    formula: 'Calls over time',
  },
  quickView: {
    flow: [
      { icon: Database, label: 'Metrics', tone: 'blue' },
      { icon: TrendingUp, label: 'Changes', tone: 'violet' },
      { icon: Sparkles, label: 'Insights', tone: 'amber' },
    ],
    formula: 'Patterns found',
  },
  callsByModel: {
    flow: [
      { icon: Bot, label: 'GPT-4o', value: '42%', tone: 'violet' },
      { icon: Bot, label: 'Claude', value: '28%', tone: 'blue' },
      { icon: Bot, label: 'Others', value: '30%', tone: 'green' },
    ],
    formula: 'Calls per model',
  },
  costByModel: {
    flow: [
      { icon: Bot, label: 'GPT-4o', tone: 'violet' },
      { icon: Bot, label: 'Claude', tone: 'blue' },
      { icon: Coins, label: 'Spend', tone: 'amber' },
    ],
    formula: 'Cost per model',
  },
  errorRate: {
    flow: [
      { icon: Bot, label: 'Model', tone: 'blue' },
      { icon: TriangleAlert, label: 'Failed', tone: 'pink' },
      { icon: Gauge, label: 'Rate', tone: 'amber' },
    ],
    formula: 'Failed ÷ Calls',
  },
  callsPage: {
    flow: [
      { icon: Search, label: 'Find', tone: 'blue' },
      { icon: FileText, label: 'Request', tone: 'violet' },
      { icon: Bot, label: 'Model', tone: 'purple' },
      { icon: Gauge, label: 'Trace', tone: 'green' },
    ],
    formula: 'One view · Every request',
  },
  sessionsPage: {
    flow: [
      { icon: UserRound, label: 'User', tone: 'blue' },
      { icon: Bot, label: 'LLM', tone: 'purple' },
      { icon: Wrench, label: 'Tools', tone: 'amber' },
      { icon: MessageSquareText, label: 'Reply', tone: 'green' },
    ],
    formula: 'One session · Full journey',
  },
  toolsPage: {
    flow: [
      { icon: Bot, label: 'Agent', tone: 'purple' },
      { icon: Wrench, label: 'Tool', tone: 'blue' },
      { icon: Timer, label: 'Runtime', tone: 'amber' },
      { icon: CircleCheck, label: 'Result', tone: 'green' },
    ],
    formula: 'Call · Measure · Inspect',
  },
  analyticsPage: {
    flow: [
      { icon: FileText, label: 'Tokens', tone: 'blue' },
      { icon: Coins, label: 'Cost', tone: 'amber' },
      { icon: Timer, label: 'Latency', tone: 'purple' },
      { icon: TrendingUp, label: 'Trend', tone: 'green' },
    ],
    formula: 'Spend × Speed',
  },
  analysisPage: {
    flow: [
      { icon: TriangleAlert, label: 'Error', tone: 'pink' },
      { icon: Activity, label: 'Signals', tone: 'blue' },
      { icon: BrainCircuit, label: 'Cause', tone: 'purple' },
      { icon: Zap, label: 'Fix', tone: 'amber' },
    ],
    formula: 'Detect · Explain · Resolve',
  },
  comparePage: {
    flow: [
      { icon: Bot, label: 'Models', tone: 'purple' },
      { icon: CircleCheck, label: 'Quality', tone: 'green' },
      { icon: Timer, label: 'Speed', tone: 'blue' },
      { icon: Coins, label: 'Cost', tone: 'amber' },
    ],
    formula: 'Compare · Choose',
  },
};

const trendData = [
  { date: 'May 1', calls: 230, failures: 18, success: 212 },
  { date: 'May 3', calls: 280, failures: 22, success: 258 },
  { date: 'May 5', calls: 320, failures: 26, success: 294 },
  { date: 'May 7', calls: 370, failures: 28, success: 342 },
  { date: 'May 9', calls: 420, failures: 32, success: 388 },
  { date: 'May 11', calls: 405, failures: 27, success: 378 },
  { date: 'May 13', calls: 490, failures: 34, success: 456 },
  { date: 'May 15', calls: 530, failures: 37, success: 493 },
  { date: 'May 17', calls: 560, failures: 40, success: 520 },
  { date: 'May 19', calls: 610, failures: 43, success: 567 },
  { date: 'May 21', calls: 665, failures: 45, success: 620 },
  { date: 'May 23', calls: 710, failures: 48, success: 662 },
];

const modelBreakdown = [
  { model: 'GPT-4o', calls: 3200, share: 42, cost: 18600 },
  { model: 'Claude 3.5', calls: 2140, share: 28, cost: 13200 },
  { model: 'Llama 3.1', calls: 1640, share: 18, cost: 7600 },
  { model: 'Gemini', calls: 980, share: 12, cost: 4100 },
];

const costByModel = [
  { name: 'GPT-4o', value: 24.1 },
  { name: 'Claude', value: 18.7 },
  { name: 'Llama', value: 10.9 },
  { name: 'Gemini', value: 7.4 },
];

const latencyBands = [
  { model: 'GPT-4o', latency: 1.6 },
  { model: 'Claude', latency: 1.8 },
  { model: 'Llama', latency: 2.2 },
  { model: 'Gemini', latency: 2.8 },
];

const callRows = [
  { timestamp: '2026-10-06 09:14:21', requestId: 'req_4980', sessionId: 'sess_872', userId: 'u_432', model: 'GPT-4o', provider: 'OpenAI', status: 'Success', latency: '1.1s', inputTokens: 1240, outputTokens: 340, totalTokens: 1580, cost: '$0.036', environment: 'Production' },
  { timestamp: '2026-10-06 09:17:55', requestId: 'req_4981', sessionId: 'sess_873', userId: 'u_218', model: 'Claude 3.5', provider: 'Anthropic', status: 'Rate Limited', latency: '2.6s', inputTokens: 910, outputTokens: 280, totalTokens: 1190, cost: '$0.071', environment: 'Production' },
  { timestamp: '2026-10-06 09:21:10', requestId: 'req_4982', sessionId: 'sess_875', userId: 'u_991', model: 'GPT-4o-mini', provider: 'OpenAI', status: 'Failed', latency: '3.4s', inputTokens: 1650, outputTokens: 0, totalTokens: 1650, cost: '$0.015', environment: 'Development' },
  { timestamp: '2026-10-06 09:24:40', requestId: 'req_4983', sessionId: 'sess_876', userId: 'u_541', model: 'Llama 3.1', provider: 'Groq', status: 'Success', latency: '1.9s', inputTokens: 1450, outputTokens: 540, totalTokens: 1990, cost: '$0.019', environment: 'Testing' },
  { timestamp: '2026-10-06 09:27:12', requestId: 'req_4984', sessionId: 'sess_878', userId: 'u_833', model: 'Gemini 1.5', provider: 'Google', status: 'Timeout', latency: '6.8s', inputTokens: 1980, outputTokens: 0, totalTokens: 1980, cost: '$0.087', environment: 'Production' },
];

const tools = [
  { name: 'Web Search', type: 'External', sessionId: 'sess_872', relatedCall: 'req_4980', status: 'Success', duration: '415ms', cost: '$0.008', timestamp: '09:14:21' },
  { name: 'Database Query', type: 'Internal', sessionId: 'sess_875', relatedCall: 'req_4982', status: 'Failed', duration: '1.2s', cost: '$0.003', timestamp: '09:21:10' },
  { name: 'REST API', type: 'External', sessionId: 'sess_878', relatedCall: 'req_4984', status: 'Timeout', duration: '3.8s', cost: '$0.017', timestamp: '09:27:12' },
  { name: 'File Search', type: 'Internal', sessionId: 'sess_876', relatedCall: 'req_4983', status: 'Success', duration: '281ms', cost: '$0.001', timestamp: '09:24:40' },
];

const alerts = [
  { name: 'High error rate', severity: 'Critical', trigger: 'Error > 8%', value: '9.4%', threshold: '8.0%', detected: '2m ago', status: 'Active' },
  { name: 'Cost spike', severity: 'Warning', trigger: 'Spend > $2K/day', value: '$2.4K', threshold: '$2.1K', detected: '18m ago', status: 'Acknowledged' },
  { name: 'Latency spike', severity: 'Warning', trigger: 'P95 > 3.0s', value: '3.4s', threshold: '3.0s', detected: '56m ago', status: 'Resolved' },
];

const errors = [
  { time: '09:21:10', id: 'err_1142', type: 'Rate Limit', model: 'GPT-4o-mini', session: 'sess_875', request: 'req_4982', message: 'Too many requests in a short period', status: 'Active', frequency: '18 times' },
  { time: '09:27:12', id: 'err_1148', type: 'Timeout', model: 'Gemini 1.5', session: 'sess_878', request: 'req_4984', message: 'Model response not returned in time budget', status: 'Mitigated', frequency: '9 times' },
  { time: '09:34:52', id: 'err_1150', type: 'Tool Error', model: 'Claude 3.5', session: 'sess_880', request: 'req_4987', message: 'Database connector rejected the schema payload', status: 'Active', frequency: '4 times' },
];

const analysisRows = [
  { scenario: 'Rate limit after traffic burst', confidence: '92%', recommendation: 'Add retry-with-backoff + queue' },
  { scenario: 'Prompt token inflation', confidence: '76%', recommendation: 'Trim context window and cache prompt' },
  { scenario: 'Model routing mismatch', confidence: '64%', recommendation: 'Shift tool-heavy tasks to cheaper fast model' },
];

const modelComparison = [
  { model: 'GPT-4o', quality: '96', latency: '1.3s', tokens: '4.1K', cost: '$0.08', errorRate: '1.2%', recommendation: 'Best overall' },
  { model: 'Claude 3.5', quality: '92', latency: '1.7s', tokens: '3.6K', cost: '$0.09', errorRate: '1.8%', recommendation: 'Strong reasoning' },
  { model: 'Llama 3.1', quality: '88', latency: '2.1s', tokens: '4.8K', cost: '$0.05', errorRate: '2.4%', recommendation: 'Cost efficient' },
  { model: 'Gemini', quality: '90', latency: '1.9s', tokens: '3.2K', cost: '$0.04', errorRate: '2.1%', recommendation: 'Balanced performance' },
];

const promptVersions = [
  { version: 'Prompt A', model: 'GPT-4o', score: '94', latency: '1.1s', tokens: '2.4K', cost: '$0.055' },
  { version: 'Prompt B', model: 'GPT-4o', score: '97', latency: '1.2s', tokens: '2.1K', cost: '$0.050' },
  { version: 'Prompt C', model: 'Claude', score: '96', latency: '1.6s', tokens: '2.7K', cost: '$0.063' },
];

const statusTone = (value) => {
  const status = value?.toLowerCase();
  if (status?.includes('success') || status?.includes('completed')) return 'success';
  if (status?.includes('failed') || status?.includes('timeout') || status?.includes('rate limited')) return 'failed';
  if (status?.includes('active') || status?.includes('warning') || status?.includes('running')) return 'warning';
  return 'info';
};

function PageHeader({ title, subtitle, explanationId }) {
  const [showExplanation, setShowExplanation] = useState(false);

  return (
    <div className="page-header">
      <div>
        <p className="eyebrow">LLM Monitor</p>
        <div className="page-title-row">
          <h1>{title}</h1>
          {explanationId && (
            <InfoButton
              id={explanationId}
              title={`${title} feature`}
              active={showExplanation}
              onClick={() => setShowExplanation((shown) => !shown)}
            />
          )}
        </div>
      </div>
      {subtitle && <p className="subtitle">{subtitle}</p>}
      {showExplanation && (
        <ExplanationPanel
          id={explanationId}
          onClose={() => setShowExplanation(false)}
        />
      )}
    </div>
  );
}

function InfoButton({ id, title, active, onClick }) {
  return (
    <button
      className={`explain-info-button${active ? ' active' : ''}`}
      type="button"
      aria-label={`Explain ${title}`}
      aria-pressed={active}
      onClick={() => onClick(id)}
      title={`Explain ${title}`}
    >
      <Info size={16} />
    </button>
  );
}

function ExplanationPanel({ id, onClose }) {
  const detail = explanations[id];
  const visual = explanationVisuals[id];
  if (!detail) return null;

  return (
    <aside className="explain-panel" aria-labelledby="explain-panel-title">
      <div className="explain-panel-header">
        <div className="explain-panel-title">
          <span className="explain-title-icon"><Info size={19} /></span>
          <div>
            <span className="explain-overline">EXPLAIN THIS</span>
            <h2 id="explain-panel-title">{detail.title}</h2>
          </div>
        </div>
        <button type="button" className="explain-close" onClick={onClose} aria-label="Close explanation">
          <X size={18} />
        </button>
      </div>

      <div className="explain-panel-content">
        <section className="explain-visual-card">
          <div className="visual-card-top">
            <span className="explain-visual-label">SIGNAL MAP</span>
            <span className="visual-live"><i /> LIVE</span>
          </div>
          {id === 'totalCalls' ? (
            <div className="signal-map">
              <div className="signal-map-grid" />
              <svg className="signal-wires" viewBox="0 0 360 160" preserveAspectRatio="none" aria-hidden="true">
                <path d="M42 80 C104 80 106 80 153 80" />
                <path d="M202 80 C251 80 259 80 318 80" />
              </svg>
              <div className="signal-source">
                <div className="signal-dots">
                  {Array.from({ length: 10 }, (_, index) => <i key={index} style={{ '--dot-index': index }} />)}
                </div>
                <span>10 REQUESTS</span>
              </div>
              <div className="signal-core">
                <span className="signal-core-ring ring-one" />
                <span className="signal-core-ring ring-two" />
                <span className="signal-core-icon"><Bot size={25} /></span>
                <small>LLM</small>
              </div>
              <div className="signal-output">
                <span className="signal-output-icon"><MessageSquareText size={18} /></span>
                <strong>10</strong>
                <small>CALLS</small>
              </div>
              <div className="signal-map-caption">USER <b>→</b> MODEL <b>→</b> RESPONSE</div>
            </div>
          ) : (
            <div className={`explain-visual-flow metric-${id}`}>
              {visual.flow.map((step, index) => {
                const StepIcon = step.icon;
                return (
                  <div className="explain-visual-group" key={`${step.label}-${index}`}>
                    <div className="explain-visual-node">
                      <span className={`visual-icon ${step.tone}`}><StepIcon size={19} /></span>
                      <strong>{step.value || step.label}</strong>
                      {step.value && <small>{step.label}</small>}
                    </div>
                    {index < visual.flow.length - 1 && <ArrowRight className="visual-connector" size={15} />}
                  </div>
                );
              })}
              <div className="explain-visual-caption">{visual.formula}</div>
            </div>
          )}
          {detail.includes && (
            <div className="feature-includes">
              <span className="feature-includes-label">INCLUDES</span>
              <div className="feature-includes-grid">
                {detail.includes.map((item) => {
                  const IncludeIcon = item.icon;
                  return (
                    <span key={item.label}>
                      <IncludeIcon size={13} />
                      {item.label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <div className="explain-result">
          <div><span>THIS PERIOD</span><strong>{detail.result}</strong></div>
          <p>{detail.resultNote}</p>
        </div>
      </div>
    </aside>
  );
}

function StatCard({ item, selectedExplanation, onExplain }) {
  const up = item.trend === 'up';
  return (
    <div className={`card stat-card${selectedExplanation === item.id ? ' explain-selected' : ''}`}>
      <div className="stat-topline">
        <div className="stat-label">{item.label}</div>
        <div className="stat-tools">
          <span className={`delta ${up ? 'up' : 'down'}`}>
            {up ? '↗' : '↘'} {item.delta}
          </span>
          <InfoButton id={item.id} title={item.label} active={selectedExplanation === item.id} onClick={onExplain} />
        </div>
      </div>
      <div className="stat-value">{item.value}</div>
      <div className="stat-meta">{item.meta}</div>
    </div>
  );
}

function Badge({ children, tone = 'info' }) {
  return <span className={`badge tone-${tone}`}>{children}</span>;
}

export function DashboardPage() {
  const [selectedExplanation, setSelectedExplanation] = useState('totalCalls');

  function explain(id) {
    setSelectedExplanation((current) => current === id ? null : id);
  }

  return (
    <div className="space-y-6 explainable-dashboard">
      <PageHeader title="Explainable Analytics" subtitle="Understand what each metric means, how it is calculated, and why it matters." />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((item) => (
          <StatCard
            key={item.label}
            item={item}
            selectedExplanation={selectedExplanation}
            onExplain={explain}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.8fr_1fr] gap-4">
        <div className="card section-card">
          <div className="section-head">
            <div>
              <div className="section-tag">Trend</div>
              <h3>Calls & Failures</h3>
            </div>
            <div className="section-tools">
              <InfoButton id="callsTrend" title="Calls and failures trend" active={selectedExplanation === 'callsTrend'} onClick={explain} />
              <button className="ghost-button"><Filter size={15} /> Filter</button>
            </div>
          </div>
          <div className="chart-shell">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <CartesianGrid stroke="#E5E7EB" strokeDasharray="6 6" vertical={false} />
                <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Line type="monotone" dataKey="calls" stroke="#3B82F6" strokeWidth={3} dot={false} />
                <Line type="monotone" dataKey="success" stroke="#10B981" strokeWidth={3} dot={false} />
                <Line type="monotone" dataKey="failures" stroke="#F97316" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card section-card">
          <div className="section-head">
            <div>
              <div className="section-tag">Insights</div>
              <h3>Quick view</h3>
            </div>
            <InfoButton id="quickView" title="Quick insights" active={selectedExplanation === 'quickView'} onClick={explain} />
          </div>
          <div className="insight-list">
            <div className="insight-item success"><CheckCircle2 size={16} /> Success rate increased 1.6% week-over-week.</div>
            <div className="insight-item warning"><TriangleAlert size={16} /> Error rate is abnormal for Gemini traffic.</div>
            <div className="insight-item info"><Clock3 size={16} /> Peak usage occurs at 10:30 AM UTC.</div>
            <div className="insight-item accent"><Wallet size={16} /> GPT-4o remains the most expensive model by 34%.</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="card section-card">
          <div className="section-head"><div><div className="section-tag">Mix</div><h3>Calls by model</h3></div><InfoButton id="callsByModel" title="Calls by model" active={selectedExplanation === 'callsByModel'} onClick={explain} /></div>
          <div className="chart-shell small">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={modelBreakdown} dataKey="share" nameKey="model" innerRadius={42} outerRadius={66} paddingAngle={2}>
                  {modelBreakdown.map((item, index) => <Cell key={item.model} fill={MODEL_COLORS[index % MODEL_COLORS.length]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="legend-list">
            {modelBreakdown.map((item, index) => (
              <div key={item.model} className="legend-row">
                <span className="dot" style={{ background: MODEL_COLORS[index % MODEL_COLORS.length] }} />
                <span>{item.model}</span>
                <strong>{item.share}%</strong>
              </div>
            ))}
          </div>
        </div>

        <div className="card section-card">
          <div className="section-head"><div><div className="section-tag">Cost</div><h3>Cost by model</h3></div><InfoButton id="costByModel" title="Cost by model" active={selectedExplanation === 'costByModel'} onClick={explain} /></div>
          <div className="chart-shell small">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={costByModel}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                  {costByModel.map((item, index) => <Cell key={item.name} fill={MODEL_COLORS[index % MODEL_COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card section-card">
          <div className="section-head"><div><div className="section-tag">Reliability</div><h3>Error rate by model</h3></div><InfoButton id="errorRate" title="Error rate by model" active={selectedExplanation === 'errorRate'} onClick={explain} /></div>
          <div className="bars-stack">
            {latencyBands.map((item, index) => (
              <div key={item.model} className="bar-row">
                <div className="bar-meta">
                  <span>{item.model}</span>
                  <strong>{(item.latency * 1.2).toFixed(1)}%</strong>
                </div>
                <div className="bar-track"><span style={{ width: `${Math.min(item.latency * 28, 100)}%`, background: MODEL_COLORS[index % MODEL_COLORS.length] }} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {selectedExplanation && (
        <ExplanationPanel
          id={selectedExplanation}
          onClose={() => setSelectedExplanation(null)}
        />
      )}
    </div>
  );
}

export function CallTracePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="LLM Call Trace" subtitle="Search, filter, and inspect every request across your model landscape." explanationId="callsPage" />

      <div className="toolbar-card card">
        <div className="toolbar-group">
          <div className="search-box"><Search size={14} /> Search request, session, user</div>
          <button className="ghost-button"><Filter size={15} /> Filters</button>
          <button className="ghost-button"><ChevronDown size={15} /> Production</button>
        </div>
      </div>

      <div className="table-card card">
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Request ID</th>
              <th>Session</th>
              <th>User</th>
              <th>Model</th>
              <th>Provider</th>
              <th>Status</th>
              <th>Latency</th>
              <th>Tokens</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {callRows.map((row) => (
              <tr key={row.requestId}>
                <td>{row.timestamp}</td>
                <td>{row.requestId}</td>
                <td>{row.sessionId}</td>
                <td>{row.userId}</td>
                <td>{row.model}</td>
                <td>{row.provider}</td>
                <td><Badge tone={statusTone(row.status)}>{row.status}</Badge></td>
                <td>{row.latency}</td>
                <td>{row.totalTokens}</td>
                <td>{row.cost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SessionsPage() {
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedSession, setSelectedSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  async function loadSessions(silent = false) {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get('/sessions');
      setSessions(data.data || []);
      setError('');
      if (selectedSessionId && !data.data?.some((session) => session.sessionId === selectedSessionId)) {
        setSelectedSessionId('');
        setSelectedSession(null);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not load session records. Check your connection and try again.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    loadSessions();
    const refreshId = window.setInterval(() => loadSessions(true), 10000);
    const clockId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(refreshId);
      window.clearInterval(clockId);
    };
  }, []);

  async function openSession(sessionId) {
    if (selectedSessionId === sessionId) {
      setSelectedSessionId('');
      setSelectedSession(null);
      return;
    }
    setSelectedSessionId(sessionId);
    setSelectedSession(null);
    setDetailLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/sessions/${encodeURIComponent(sessionId)}`);
      setSelectedSession(data.data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not load this session replay.');
    } finally {
      setDetailLoading(false);
    }
  }

  function formatTime(value) {
    if (!value || !Number.isFinite(new Date(value).getTime())) return 'Unavailable';
    return new Date(value).toLocaleString();
  }

  function formatDuration(durationMs) {
    if (!Number.isFinite(durationMs) || durationMs < 0) return 'Unavailable';
    if (durationMs < 1000) return `${durationMs} ms`;
    const seconds = Math.floor(durationMs / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    return [hours ? `${hours}h` : '', minutes ? `${minutes}m` : '', `${remainingSeconds}s`].filter(Boolean).join(' ');
  }

  function formatTokens(usage) {
    if (!usage || usage.total == null) return 'Unavailable';
    return `${usage.total.toLocaleString()}${usage.complete ? '' : ` (${usage.reportedCalls} of ${usage.callCount || '?'} calls reported)`}`;
  }

  function currentDuration(session) {
    if (session.status !== 'running' || !session.startedAt) return session.durationMs;
    return Math.max(0, now - new Date(session.startedAt).getTime());
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Session Tracking & Replay" subtitle="Review real LLM requests and tool executions grouped by their stored session IDs." />

      {error && <div className="evaluation-error-banner" role="alert"><TriangleAlert size={16} />{error}<button type="button" onClick={() => loadSessions()}><RotateCw size={14} /> Retry</button></div>}
      {loading ? (
        <div className="card section-card">Loading session records…</div>
      ) : sessions.length === 0 ? (
        <div className="card section-card">
          <h2 className="font-display text-sm font-semibold text-text">No sessions yet</h2>
          <p className="text-sm text-muted">Sessions appear here after authenticated LLM calls are recorded with their backend-generated session IDs.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {sessions.map((session) => {
            const tokenUsage = session.tokenUsage?.total;
            const durationMs = currentDuration(session);
            return (
              <button
                type="button"
                key={session.sessionId}
                onClick={() => openSession(session.sessionId)}
                aria-expanded={selectedSessionId === session.sessionId}
                className="card section-card text-left"
              >
                <div className="session-header">
                  <div>
                    <p className="section-tag">Session</p>
                    <h3 className="break-all">{session.sessionId}</h3>
                  </div>
                  <Badge tone={statusTone(session.status)}>{session.status}</Badge>
                </div>
                <div className="session-meta">
                  <span>User: {session.user?.name || session.user?.email || 'Unavailable'}</span>
                  <span>Created: {formatTime(session.createdAt)}</span>
                  <span>Started: {formatTime(session.startedAt)}</span>
                  <span>Duration: {formatDuration(durationMs)}</span>
                </div>
                <div className="session-stats">
                  <div><strong>{session.llmCallCount}</strong><span>LLM calls</span></div>
                  <div><strong>{session.toolCallCount}</strong><span>Tool calls</span></div>
                  <div><strong>{formatTokens({ ...tokenUsage, callCount: session.llmCallCount })}</strong><span>Reported tokens</span></div>
                </div>
                <span className="text-xs text-muted">{selectedSessionId === session.sessionId ? 'Close replay' : 'Open session replay'}</span>
              </button>
            );
          })}
        </div>
      )}

      {selectedSessionId && (
        <section className="card section-card" aria-live="polite">
          {detailLoading ? <p className="text-sm text-muted">Loading session replay…</p> : selectedSession ? (
            <>
              <div className="session-header">
                <div><p className="section-tag">Session replay</p><h2 className="break-all">{selectedSession.sessionId}</h2></div>
                <Badge tone={statusTone(selectedSession.status)}>{selectedSession.status}</Badge>
              </div>
              <div className="session-meta">
                <span>User: {selectedSession.user?.name || selectedSession.user?.email || 'Unavailable'}</span>
                <span>Started: {formatTime(selectedSession.startedAt)}</span>
                <span>Ended: {formatTime(selectedSession.endedAt)}</span>
                <span>Duration: {formatDuration(currentDuration(selectedSession))}</span>
              </div>
              <div className="space-y-3">
                {selectedSession.events.map((event) => (
                  <article key={event.id} className="timeline-box">
                    <div className="session-header">
                      <div>
                        <p className="section-tag">{event.type.replaceAll('_', ' ')}</p>
                        <h3>{event.label}</h3>
                      </div>
                      <Badge tone={statusTone(event.status)}>{event.status}</Badge>
                    </div>
                    <div className="session-meta">
                      <span>Time: {formatTime(event.at)}</span>
                      {event.requestId && <span>Request: {event.requestId}</span>}
                      {event.latencyMs != null && <span>Latency: {event.latencyMs} ms</span>}
                      {event.durationMs != null && <span>Duration: {event.durationMs} ms</span>}
                      {event.inputTokens != null && <span>Input tokens: {event.inputTokens}</span>}
                      {event.outputTokens != null && <span>Output tokens: {event.outputTokens}</span>}
                    </div>
                    {event.detail && <p className="whitespace-pre-wrap break-words text-sm text-muted">{event.detail}</p>}
                    {event.input && <pre className="whitespace-pre-wrap break-words text-xs text-muted">{typeof event.input === 'string' ? event.input : JSON.stringify(event.input, null, 2)}</pre>}
                    {event.errorMessage && <p className="text-sm text-crit">Error: {event.errorMessage}</p>}
                  </article>
                ))}
              </div>
            </>
          ) : <p className="text-sm text-muted">No replay data is available for this session.</p>}
        </section>
      )}
    </div>
  );
}

export function ToolsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Tool Call Tracking" subtitle="Understand which tools were used, how long they ran, and which failures need attention." explanationId="toolsPage" />
      <div className="table-card card">
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Type</th>
              <th>Session</th>
              <th>Related LLM call</th>
              <th>Duration</th>
              <th>Status</th>
              <th>Cost</th>
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {tools.map((tool) => (
              <tr key={`${tool.name}-${tool.timestamp}`}>
                <td>{tool.name}</td>
                <td>{tool.type}</td>
                <td>{tool.sessionId}</td>
                <td>{tool.relatedCall}</td>
                <td>{tool.duration}</td>
                <td><Badge tone={statusTone(tool.status)}>{tool.status}</Badge></td>
                <td>{tool.cost}</td>
                <td>{tool.timestamp}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AnalyticsPage() {
  const spendSeries = [
    { month: 'Jan', spend: 8 }, { month: 'Feb', spend: 10 }, { month: 'Mar', spend: 12 }, { month: 'Apr', spend: 15 }, { month: 'May', spend: 20 }, { month: 'Jun', spend: 18 },
  ];
  const latencySeries = [
    { day: 'Mon', p95: 2.3 }, { day: 'Tue', p95: 2.8 }, { day: 'Wed', p95: 2.6 }, { day: 'Thu', p95: 3.1 }, { day: 'Fri', p95: 2.7 }, { day: 'Sat', p95: 3.4 }, { day: 'Sun', p95: 2.9 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Cost & latency analysis" subtitle="Surface the costs, spikes, and slowdowns that shape application performance." explanationId="analyticsPage" />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="card section-card">
          <div className="section-head"><div><div className="section-tag">Spend</div><h3>Cost over time</h3></div></div>
          <div className="chart-shell medium">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={spendSeries}>
                <defs>
                  <linearGradient id="spentFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#6366F1" stopOpacity={0.35} /><stop offset="95%" stopColor="#6366F1" stopOpacity={0.02} /></linearGradient>
                </defs>
                <CartesianGrid stroke="#E5E7EB" strokeDasharray="6 6" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Area type="monotone" dataKey="spend" stroke="#6366F1" fill="url(#spentFill)" strokeWidth={3} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card section-card">
          <div className="section-head"><div><div className="section-tag">Latency</div><h3>Latency distribution</h3></div></div>
          <div className="chart-shell medium">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={latencySeries}>
                <CartesianGrid stroke="#E5E7EB" strokeDasharray="6 6" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="p95" barSize={18} fill="#8B5CF6" radius={[8, 8, 0, 0]} />
                <Line type="monotone" dataKey="p95" stroke="#F59E0B" strokeWidth={3} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="card section-card">
        <div className="section-head"><div><div className="section-tag">Recommendations</div><h3>Combined insights</h3></div></div>
        <div className="insight-list compact">
          <div className="insight-item accent"><Zap size={16} /> Model routing changes could reduce cost by 18% without affecting SLA.</div>
          <div className="insight-item warning"><Gauge size={16} /> Latency spikes align with increased tool-call volume after 9:00 AM UTC.</div>
          <div className="insight-item success"><TrendingUp size={16} /> GPT-4o is 35% more expensive but only 5% faster than Claude for medium tasks.</div>
        </div>
      </div>
    </div>
  );
}

export function ErrorsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Error vault" subtitle="Centralize model, API, and tool errors with filtered context and triage actions." />
      <div className="table-card card">
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Error ID</th>
              <th>Error type</th>
              <th>Model</th>
              <th>Session</th>
              <th>Request</th>
              <th>Status</th>
              <th>Frequency</th>
            </tr>
          </thead>
          <tbody>
            {errors.map((error) => (
              <tr key={error.id}>
                <td>{error.time}</td>
                <td>{error.id}</td>
                <td>{error.type}</td>
                <td>{error.model}</td>
                <td>{error.session}</td>
                <td>{error.request}</td>
                <td><Badge tone={statusTone(error.status)}>{error.status}</Badge></td>
                <td>{error.frequency}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AlertsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Alert management" subtitle="Acknowledge, resolve, and correlate operational anomalies across incidents and model health." />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {alerts.map((alert) => (
          <div key={alert.name} className="card section-card">
            <div className="session-header">
              <div>
                <p className="section-tag">Alert</p>
                <h3>{alert.name}</h3>
              </div>
              <Badge tone={alert.severity === 'Critical' ? 'failed' : 'warning'}>{alert.severity}</Badge>
            </div>
            <div className="alert-grid">
              <div><span>Trigger</span><strong>{alert.trigger}</strong></div>
              <div><span>Current</span><strong>{alert.value}</strong></div>
              <div><span>Threshold</span><strong>{alert.threshold}</strong></div>
              <div><span>Detected</span><strong>{alert.detected}</strong></div>
            </div>
            <div className="alert-actions">
              <button className="primary-button small">Resolve</button>
              <button className="ghost-button small">Acknowledge</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="AI root-cause analysis" subtitle="Use the signal trail to identify root causes, compare likely scenarios, and recommend the next fix." explanationId="analysisPage" />

      <div className="card section-card">
        <div className="analysis-header">
          <div>
            <p className="section-tag">Failed request</p>
            <h3>req_4982</h3>
          </div>
          <Badge tone="failed">Rate limit</Badge>
        </div>
        <div className="analysis-grid">
          {analysisRows.map((row) => (
            <div key={row.scenario} className="analysis-box">
              <div className="analysis-label">{row.scenario}</div>
              <div className="analysis-confidence">Confidence {row.confidence}</div>
              <div className="analysis-reco">{row.recommendation}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card section-card">
        <div className="section-head"><div><div className="section-tag">Flow</div><h3>Root-cause timeline</h3></div></div>
        <div className="timeline-box vertical">
          <div className="timeline-node active"><span>Normal request</span></div>
          <div className="timeline-node"><span>Traffic increase</span></div>
          <div className="timeline-node"><span>Latency increase</span></div>
          <div className="timeline-node"><span>Rate limit</span></div>
          <div className="timeline-node"><span>Request failure</span></div>
        </div>
      </div>
    </div>
  );
}

export function ComparisonPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Model & prompt comparison" subtitle="Compare models and prompt revisions side-by-side to choose the most effective configuration." explanationId="comparePage" />

      <div className="table-card card">
        <h3 className="table-title">Model comparison</h3>
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Quality</th>
              <th>Latency</th>
              <th>Tokens</th>
              <th>Cost</th>
              <th>Error rate</th>
              <th>Recommendation</th>
            </tr>
          </thead>
          <tbody>
            {modelComparison.map((row) => (
              <tr key={row.model}>
                <td>{row.model}</td>
                <td>{row.quality}</td>
                <td>{row.latency}</td>
                <td>{row.tokens}</td>
                <td>{row.cost}</td>
                <td>{row.errorRate}</td>
                <td><Badge tone='success'>{row.recommendation}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="table-card card">
        <h3 className="table-title">Prompt comparison</h3>
        <table>
          <thead>
            <tr>
              <th>Prompt Version</th>
              <th>Model</th>
              <th>Response Score</th>
              <th>Latency</th>
              <th>Tokens</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {promptVersions.map((row) => (
              <tr key={row.version}>
                <td>{row.version}</td>
                <td>{row.model}</td>
                <td>{row.score}</td>
                <td>{row.latency}</td>
                <td>{row.tokens}</td>
                <td>{row.cost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" subtitle="Manage teams, environments, and platform policies for your observability stack." />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="card section-card">
          <div className="section-head"><div><div className="section-tag">Workspace</div><h3>Environment controls</h3></div></div>
          <div className="settings-list">
            <div className="set-row"><span>Production</span><Badge tone="success">Live</Badge></div>
            <div className="set-row"><span>Development</span><Badge tone="info">Preview</Badge></div>
            <div className="set-row"><span>Testing</span><Badge tone="warning">Staging</Badge></div>
          </div>
        </div>
        <div className="card section-card">
          <div className="section-head"><div><div className="section-tag">Security</div><h3>Data governance</h3></div></div>
          <div className="settings-list">
            <div className="set-row"><span>Pii masking</span><Badge tone="success">Enabled</Badge></div>
            <div className="set-row"><span>Audit retention</span><span>365 days</span></div>
            <div className="set-row"><span>Access policy</span><span>RBAC enforced</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
