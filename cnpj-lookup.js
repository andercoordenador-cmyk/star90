export function normalizeCnpj(value) {
  if (typeof value !== 'string') return '';
  const cnpj = value.trim().replace(/[.\/\s-]/g, '');
  return /^[0-9A-Za-z]{12}[0-9]{2}$/.test(cnpj) ? cnpj.toUpperCase() : '';
}

export const cnpjMessages = {
  invalid: 'Informe um CNPJ válido com 14 caracteres. As duas últimas posições devem ser números.',
  not_found: 'CNPJ não encontrado. Confira o número.',
  incomplete: 'A consulta não retornou um nome para esse CNPJ.',
  unavailable: 'A consulta de CNPJ está indisponível. Tente novamente ou preencha os dados manualmente.',
};

const field = value => typeof value === 'string' ? value.trim().slice(0, 300) : '';
const brasilApi = {
  name: 'BrasilAPI',
  endpoint: 'https://brasilapi.com.br/api/cnpj/v1/',
  fields: company => ({
    cnpj: company?.cnpj,
    tradeName: company?.nome_fantasia,
    legalName: company?.razao_social,
    industry: company?.cnae_fiscal_descricao,
    city: company?.municipio,
    state: company?.uf,
  }),
};
const cnpjWs = {
  name: 'CNPJ.ws',
  endpoint: 'https://publica.cnpj.ws/cnpj/',
  fields: company => {
    const office = company?.estabelecimento;
    return {
      cnpj: office?.cnpj,
      tradeName: office?.nome_fantasia,
      legalName: company?.razao_social,
      industry: office?.atividade_principal?.descricao,
      city: office?.cidade?.nome,
      state: office?.estado?.sigla,
    };
  },
};

async function lookupProvider(provider, cnpj, fetchCompany) {
  const source = provider.endpoint + cnpj;
  try {
    const response = await fetchCompany(source, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4000),
    });
    if (response.status === 400) return { status: 'invalid' };
    if (response.status === 404) return { status: 'not_found' };
    if (!response.ok) return { status: 'unavailable' };

    const company = provider.fields(await response.json());
    const legalName = field(company.legalName);
    const name = field(company.tradeName) || legalName;
    if (!name) return { status: 'incomplete' };
    if (normalizeCnpj(company.cnpj) !== cnpj) return { status: 'unavailable' };

    return {
      status: 'found',
      cnpj,
      name,
      legalName,
      industry: field(company.industry),
      location: [field(company.city), field(company.state)].filter(Boolean).join(' / '),
      source,
      sourceName: provider.name,
    };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function lookupCnpj(value, fetchCompany = fetch) {
  const cnpj = normalizeCnpj(value);
  if (!cnpj) return { status: 'invalid' };

  const result = await lookupProvider(brasilApi, cnpj, fetchCompany);
  if (['found', 'invalid', 'not_found'].includes(result.status)) return result;

  const fallback = await lookupProvider(cnpjWs, cnpj, fetchCompany);
  // A negative response from the fallback does not establish what the primary would have found.
  return fallback.status === 'found' ? fallback : result;
}
