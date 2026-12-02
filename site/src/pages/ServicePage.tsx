import { useParams } from 'react-router-dom'
import { getServiceBySlug } from '../data/content'
import { useLang } from '../lib/i18n'
import { useSeo } from '../hooks/useSeo'
import ProductPage from './ProductPage'
import type { Service } from '../../../crm/shared/data/services'
import ServiceHero from '../components/sections/ServiceHero'
import AiServices from '../components/sections/AiServices'
import ProducingGallery from '../components/sections/ProducingGallery'
import Pricing from '../components/sections/Pricing'
import Advantages from '../components/sections/Advantages'
import ProcessTabs from '../components/sections/ProcessTabs'
import AiImplementation from '../components/sections/AiImplementation'
import Results from '../components/sections/Results'
import LeadCapture from '../components/sections/LeadCapture'
import CatalogSection from '../components/sections/CatalogSection'

function ServiceView({ service, slug }: { service: Service; slug: string }) {
  useSeo({
    title: `${service.navLabel} — ST96`,
    description: service.tagline ?? '',
    path: `/${slug}`,
  })

  return (
    <>
      <ServiceHero service={service} />
      {service.slug === 'ai' && <AiServices />}
      {service.offers && service.offers.length > 0 && <ProducingGallery service={service} />}
      {service.pricing && <Pricing service={service} />}
      <Advantages service={service} />
      <ProcessTabs service={service} />
      {service.aiBlock && <AiImplementation service={service} />}
      <Results service={service} />
      <CatalogSection page={service.slug} />
      <LeadCapture service={service} />
    </>
  )
}

/**
 * Диспетчер /:slug: известные сервисы — ServiceView, товары каталога — ProductPage.
 * Раньше слаги товаров редиректили на главную; теперь у них отдельные страницы.
 */
export default function ServicePage() {
  const { slug } = useParams()
  const lang = useLang()
  const service = getServiceBySlug(lang, slug ?? '')

  if (!service) return <ProductPage />
  return <ServiceView service={service} slug={slug ?? ''} />
}
