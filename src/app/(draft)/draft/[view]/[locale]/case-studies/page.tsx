import { indexPage } from '@/public-site/pages'

const route = indexPage('case-studies', 'Case studies')
export const generateMetadata = route.metadata
export default route.Page
export const dynamic = 'force-dynamic'
