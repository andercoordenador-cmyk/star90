UPDATE agency_tasks
SET status='done'
WHERE status='review' AND length(trim(result))>0;
