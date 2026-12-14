with ranked as (select id, valor, row_number() over (partition by categoria order by valor desc) as rn from produtos) select * from ranked where rn <= 3;
