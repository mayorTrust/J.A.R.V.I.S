import { motion } from 'motion/react';

export function AiCoreVisualizer({ state = 'idle', audioLevel = 0, internetOnline = true }) {
  // state: 'idle' | 'listening' | 'processing' | 'speaking' | 'offline'
  const effectiveState = !internetOnline && state === 'idle' ? 'offline' : state;
  const scaleBoost =
    effectiveState === 'listening' || effectiveState === 'speaking'
      ? 1 + Math.min(0.18, audioLevel * 0.22)
      : 1;

  const stateLabels = {
    idle: 'Standby · Ready',
    listening: 'Listening · Microphone Active',
    processing: 'Reasoning · Evaluating Context',
    speaking: 'Speaking · Voice Output Active',
    offline: 'Offline · Local Utilities Operational',
  };

  const ringColor =
    effectiveState === 'listening'
      ? '#9F654F'
      : effectiveState === 'speaking'
        ? '#D6D6D6'
        : effectiveState === 'processing'
          ? '#C28A6D'
          : effectiveState === 'offline'
            ? '#574C32'
            : '#9B9A98';

  const bars = 32;

  return (
    <div className="flex flex-col items-center justify-center py-6 select-none">
      <div className="relative w-56 h-56 flex items-center justify-center">
        {/* Outer architectural coordinate ring */}
        <motion.svg
          viewBox="0 0 240 240"
          className="absolute inset-0 w-full h-full"
          animate={{
            rotate: effectiveState === 'processing' ? 360 : effectiveState === 'idle' ? 360 : 180,
          }}
          transition={{
            duration: effectiveState === 'processing' ? 8 : 48,
            ease: 'linear',
            repeat: Infinity,
          }}
        >
          <circle
            cx="120"
            cy="120"
            r="108"
            fill="none"
            stroke="#2C2822"
            strokeWidth="1"
            strokeDasharray={effectiveState === 'offline' ? '4 6' : '2 10'}
          />
          <circle
            cx="120"
            cy="120"
            r="96"
            fill="none"
            stroke={ringColor}
            strokeOpacity="0.35"
            strokeWidth="1"
            strokeDasharray="44 18 12 18"
          />
        </motion.svg>

        {/* Counter-rotating harmonic precision ring */}
        <motion.svg
          viewBox="0 0 240 240"
          className="absolute inset-0 w-full h-full"
          animate={{ rotate: -360 }}
          transition={{
            duration: effectiveState === 'processing' ? 5 : 32,
            ease: 'linear',
            repeat: Infinity,
          }}
        >
          <circle
            cx="120"
            cy="120"
            r="80"
            fill="none"
            stroke="#49382B"
            strokeWidth="1.5"
            strokeDasharray="60 30 8 30"
          />
          {/* Radial tick marks */}
          {Array.from({ length: bars }).map((_, idx) => {
            const angle = (idx / bars) * Math.PI * 2;
            const reactive =
              effectiveState === 'listening' || effectiveState === 'speaking'
                ? Math.sin(idx * 0.9 + audioLevel * 14) * (4 + audioLevel * 12)
                : 0;
            const r1 = 64;
            const r2 = 68 + Math.max(0, reactive);
            const x1 = 120 + Math.cos(angle) * r1;
            const y1 = 120 + Math.sin(angle) * r1;
            const x2 = 120 + Math.cos(angle) * r2;
            const y2 = 120 + Math.sin(angle) * r2;
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={ringColor}
                strokeOpacity={effectiveState === 'offline' ? 0.3 : 0.72}
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            );
          })}
        </motion.svg>

        {/* Central reactive aperture */}
        <motion.div
          animate={{
            scale: scaleBoost,
            opacity: effectiveState === 'offline' ? 0.55 : 1,
          }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-24 h-24 rounded-full border border-[#D6D6D6]/20 bg-[#171512] flex items-center justify-center shadow-[0_0_40px_rgba(159,101,79,0.12)]"
        >
          <motion.div
            animate={
              effectiveState === 'idle'
                ? { scale: [0.94, 1.04, 0.94], opacity: [0.65, 0.9, 0.65] }
                : effectiveState === 'processing'
                  ? { scale: [0.9, 1.08, 0.9], opacity: [0.75, 1, 0.75] }
                  : { scale: 1 + audioLevel * 0.2, opacity: 0.95 }
            }
            transition={
              effectiveState === 'idle' || effectiveState === 'processing'
                ? { duration: effectiveState === 'processing' ? 1.4 : 4, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.1 }
            }
            className="w-12 h-12 rounded-full border flex items-center justify-center"
            style={{
              borderColor: ringColor,
              background:
                effectiveState === 'listening'
                  ? 'radial-gradient(circle, rgba(159,101,79,0.38) 0%, rgba(17,16,13,0.9) 75%)'
                  : effectiveState === 'speaking'
                    ? 'radial-gradient(circle, rgba(214,214,214,0.28) 0%, rgba(17,16,13,0.9) 75%)'
                    : 'radial-gradient(circle, rgba(87,76,50,0.32) 0%, rgba(17,16,13,0.9) 75%)',
            }}
          >
            <div
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: ringColor }}
            />
          </motion.div>
        </motion.div>
      </div>

      <div className="mt-3 text-center">
        <p className="text-xs font-mono tracking-wide text-[#9B9A98]">
          {stateLabels[effectiveState] || stateLabels.idle}
        </p>
      </div>
    </div>
  );
}
