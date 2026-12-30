import type { Job } from './jobs'

// This catalog is deliberately explicit: mentions are reproducible without a model
// and unrecognized skills are not invented. It is not a full skills taxonomy.
const technology: Array<[string, RegExp]> = [
  ['Python', /\bpython(?:\s*3)?\b/i], ['TypeScript', /\btypescript\b/i], ['JavaScript', /\bjavascript\b/i],
  ['Java', /\bjava\b/i], ['C#', /(?:^|[^\w])c#(?![\w#])/i], ['C++', /(?:^|[^\w])c\+\+(?![\w+])/i],
  ['Go', /\bgolang\b|\bgo\s+(?:programming|developer|language)\b|\b(?:experience|proficien\w*) (?:in|with) go\b/i],
  ['Rust', /\brust\b/i], ['Kotlin', /\bkotlin\b/i], ['Swift', /\bswift(?:ui|\s+(?:development|programming))\b/i],
  ['Ruby', /\bruby(?: on rails)?\b/i], ['PHP', /\bphp\b/i], ['Scala', /\bscala\b/i],
  ['SQL', /\bsql\b/i], ['PostgreSQL', /\bpostgres(?:ql)?\b/i], ['MySQL', /\bmysql\b/i],
  ['MongoDB', /\bmongodb\b/i], ['Redis', /\bredis\b/i], ['Snowflake', /\bsnowflake\b/i], ['dbt', /\bdbt\b/i],
  ['Kafka', /\bkafka\b/i], ['Apache Spark', /\b(?:apache spark|pyspark)\b/i],
  ['React', /\breact(?:\.js|js| native)?\b/i], ['Angular', /\bangular(?:js)?\b/i], ['Vue', /\bvue(?:\.js|js)?\b/i],
  ['Node.js', /\bnode(?:\.js|js)\b/i], ['Django', /\bdjango\b/i], ['Spring Boot', /\bspring boot\b/i],
  ['Kubernetes', /\b(?:kubernetes|k8s)\b/i], ['Docker', /\bdocker\b/i], ['Terraform', /\bterraform\b/i],
  ['Linux', /\blinux\b/i], ['Git', /\bgit\b/i], ['CI/CD', /\bci\s*\/\s*cd\b|\bcontinuous integration\b/i],
  ['AWS', /\b(?:aws|amazon web services)\b/i], ['Azure', /\bazure\b/i], ['Google Cloud', /\b(?:google cloud|gcp)\b/i],
  ['Power BI', /\bpower\s*bi\b/i], ['Tableau', /\btableau\b/i], ['Excel', /\b(?:microsoft\s+excel|excel\s+(?:skills|proficiency|spreadsheets))\b/i],
  ['GraphQL', /\bgraphql\b/i], ['REST APIs', /\brest(?:ful)?\s+api/i], ['Machine learning', /\bmachine learning\b/i],
  ['Large language models', /\b(?:large language models?|llms?)\b/i], ['PyTorch', /\bpytorch\b/i],
  ['TensorFlow', /\btensorflow\b/i], ['Salesforce', /\bsalesforce\b/i]
]

// Product names matched with their usual capitalization, so ordinary words such as "chef" or "vault" are ignored.
const tools = ['Jenkins', 'GitHub Actions', 'GitHub', 'GitLab CI', 'GitLab', 'Bitbucket', 'Bamboo', 'TeamCity', 'CircleCI', 'Argo CD', 'ArgoCD', 'Azure DevOps',
  'Ansible', 'Chef', 'Puppet', 'SaltStack', 'CloudFormation', 'Pulumi', 'Packer', 'Vagrant', 'Helm', 'Istio', 'OpenShift', 'Rancher', 'Podman', 'EKS', 'ECS', 'AKS', 'GKE',
  'EC2', 'S3', 'IAM', 'VPC', 'Lambda', 'CloudWatch', 'DynamoDB', 'RDS', 'Redshift', 'BigQuery', 'Databricks', 'Airflow', 'Hadoop', 'Hive', 'Spark',
  'Prometheus', 'Grafana', 'Datadog', 'Splunk', 'New Relic', 'Dynatrace', 'Nagios', 'Zabbix', 'PagerDuty', 'ELK', 'Elasticsearch', 'Logstash', 'Kibana', 'OpenTelemetry',
  'Nexus', 'Artifactory', 'JFrog', 'SonarQube', 'Maven', 'Gradle', 'CMake', 'Bazel', 'MSBuild', 'npm', 'Perforce', 'ClearCase', 'Subversion', 'SVN', 'TFS',
  'Jira', 'JIRA', 'Confluence', 'ServiceNow', 'Bash', 'PowerShell', 'Groovy', 'Perl', 'Ubuntu', 'RHEL', 'CentOS', 'Windows Server', 'VMware', 'vSphere', 'ESXi', 'KVM', 'Hyper-V',
  'Nginx', 'NGINX', 'Apache', 'Tomcat', 'HAProxy', 'Vault', 'Consul', 'Okta', 'LDAP', 'mTLS', 'OAuth', 'RabbitMQ', 'ActiveMQ', 'gRPC', 'Oracle', 'SQL Server', 'Cassandra', 'SQLite',
  'Flask', 'FastAPI', 'Pandas', 'NumPy', 'Next.js', 'Express.js', 'HTML', 'CSS', 'Tailwind CSS', '.NET', 'ASP.NET', 'Selenium', 'Cypress', 'Playwright', 'JUnit', 'pytest', 'Postman',
  'Agile', 'Scrum', 'Kanban', 'ITIL', 'SOX', 'HIPAA', 'SAP', 'HubSpot', 'QuickBooks', 'Figma', 'Photoshop', 'AutoCAD', 'MATLAB', 'SPSS', 'SAS']

export function mentionedTechnologies(text: string): string[] {
  const found = technology.flatMap(([name, pattern]) => {
    const at = text.search(pattern)
    return at < 0 ? [] : [{ name, at }]
  })
  for (const name of tools) {
    const at = text.search(new RegExp(`(?<![\\p{L}\\p{N}.])${name.replace(/[.]/g, '\\.')}(?![\\p{L}\\p{N}])`, 'u'))
    if (at >= 0) found.push({ name, at })
  }
  return found.sort((a, b) => a.at - b.at).map(item => item.name)
}

export function observedSkills(job: Job): string[] {
  const found = new Map<string, string>()
  for (const skill of job.skills ?? []) if (skill.trim()) found.set(skill.trim().toLowerCase(), skill.trim())
  for (const [skill, pattern] of technology) {
    if (pattern.test(`${job.title}\n${job.description}`)) found.set(skill.toLowerCase(), skill)
  }
  return [...found.values()]
}

type Salary = NonNullable<Job['salary']>

export function advertisedPay(job: Job): Salary | undefined {
  if (job.salary) return job.salary
  const range = /(?:(?:USD|CAD|US|CA)\s*)?\$\s*(\d{2,3}(?:[,.]\d{2,3})?|\d{4,7})\s*(k)?\s*(?:-|–|—|to)\s*(?:(?:USD|CAD|US|CA)\s*)?\$?\s*(\d{2,3}(?:[,.]\d{2,3})?|\d{4,7})\s*(k)?\b/ig
  const candidates: Salary[] = []
  const lines = job.description.split('\n')
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim()
    if (line.length > 650 || /(?:total compensation|equity|stock|bonus|commission|ote\b|stipend)/i.test(line)) continue
    const heading = index > 0 ? lines[index - 1].trim() : ''
    const context = /^(?:base)?\s*(?:salary|pay|compensation)(?: range)?[\s:]*$/i.test(heading) ? `${heading} ${line}` : line
    if (!/\b(?:base salary|base pay|salary|pay range|hourly pay|hourly rate|annual pay)\b/i.test(context)) continue
    for (const match of line.matchAll(range)) {
      const readAmount = (value: string, thousands: string | undefined) => Number(value.replace(/,/g, '')) * (thousands ? 1000 : 1)
      const min = readAmount(match[1], match[2])
      const max = readAmount(match[3], match[4])
      const explicitUsd = /\b(?:USD|US\$|US dollars)\b/i.test(context) || /\bUS\$/i.test(context)
      const explicitCad = /\b(?:CAD|canadian dollars)\b/i.test(context) || /\bCA\$/i.test(context)
      if (explicitUsd && explicitCad) continue
      // Do not infer the currency or pay period solely from numeric magnitude.
      const currency = explicitUsd ? 'USD' : explicitCad ? 'CAD' : undefined
      const hourly = /\b(?:hourly|per hour)\b|\/\s*(?:hr|hour)\b/i.test(context)
      const annually = /\b(?:annual(?:ly)?|per year|yearly)\b|\/\s*(?:yr|year)\b/i.test(context)
      if (!currency || hourly === annually || min < 0 || max < min) continue
      candidates.push({ min, max, currency, unit: hourly ? 'hour' : 'year' })
    }
  }
  return candidates.length === 1 ? candidates[0] : undefined
}
