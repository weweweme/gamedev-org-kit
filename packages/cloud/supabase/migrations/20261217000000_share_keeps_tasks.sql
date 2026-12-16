-- A plan shared without money keeps its work items: only actual spending leaves progress.
create or replace function public.strip_plan_costs(plan jsonb)
returns jsonb
language sql
immutable
as $$
  select (plan - array['roleRates', 'nodeRates', 'contracts', 'fixedCosts', 'funding', 'progress'])
    || case
      when coalesce(plan -> 'progress', '{}'::jsonb) - 'spending' in ('{}'::jsonb, 'null'::jsonb)
        then '{}'::jsonb
      else jsonb_build_object('progress', (plan -> 'progress') - 'spending')
    end;
$$;
