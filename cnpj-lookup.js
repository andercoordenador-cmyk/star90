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

export async function lookupCnpj(value, fetchCompany = fetch) {
  const cnpj = normalizeCnpj(value);
  if (!cnpj) return { status: 'invalid' };

  const source = 'https://brasilapi.com.br/api/cnpj/v1/' + cnpj;
  try {
    const response = await fetchCompany(source, { signal: AbortSignal.timeout(8000) });
    if (response.status === 400) return { status: 'invalid' };
    if (response.status === 404) return { status: 'not_found' };
    if (!response.ok) return { status: 'unavailable' };

    const company = await response.json();
    const legalName = field(company?.razao_social);
    const name = field(company?.nome_fantasia) || legalName;
    if (!name) return { status: 'incomplete' };

    return {
      status: 'found',
      cnpj,
      name,
      legalName,
      industry: field(company.cnae_fiscal_descricao),
      location: [field(company.municipio), field(company.uf)].filter(Boolean).join(' / '),
      source,
    };
  } catch {
    return { status: 'unavailable' };
  }
}
