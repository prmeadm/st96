import AgentScene from '../ui/AgentScene'
import SolutionScene from '../ui/SolutionScene'
import { solutionScenes } from '../../data/solutionScenes'
import type { Lang } from '../../lib/i18n'

/**
 * Анимированный баннер товара внутри карточки: те же живые сцены, что на /ai
 * (фиолетовый фон, три типографических такта). Для ai-agents — сцена AI-агента.
 */
export default function CatalogScene({ slug, lang }: { slug: string; lang: Lang }) {
  if (slug === 'ai-agents') return <AgentScene lang={lang} />
  if (solutionScenes[slug]) return <SolutionScene slug={slug} lang={lang} />
  return null
}
