// StatCard.jsx
// A single stat tile — white rounded card, small muted label, big dark number.
//
// Usage:
//   <StatCard label="Total calls" value="312" />
//   <StatCard label="Success rate" value="96%" />

export default function StatCard({ label, value, sub }) {
  return (
    <div className="bg-[#FBE4E6] rounded-2xl p-5 flex-1 min-w-[150px]">
      <div className="text-xs font-medium text-[#8B2A3D]">{label}</div>
      <div className="text-3xl font-bold text-[#2B1316] mt-1">{value}</div>
      {sub && <div className="text-xs text-[#B5566A] mt-1">{sub}</div>}
    </div>
  );
}