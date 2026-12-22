function [history,current] = factor_signals(dates,factors,origin)
%FACTOR_SIGNALS Quarterly sums with weights [1,2,3,2,1], latest month first.
weights=[1;2;3;2;1];
ends=dates(mod(month(dates),3)==0);
n=size(factors,2);
signals=NaN(numel(ends),n);
for k=1:numel(ends)
    months=ends(k)-calmonths(0:4);
    [found,rows]=ismember(months,dates);
    if all(found); signals(k,:)=weights'*factors(rows,:); end
end
history=array2timetable(signals,'RowTimes',ends,'VariableNames',compose("factor_%d",1:n));
history.Properties.DimensionNames{1}='Time';
target=dateshift(origin,'start','quarter')+calmonths(2);
months=target-calmonths(0:4);
x=NaN(5,n); [found,rows]=ismember(months,dates); x(found,:)=factors(rows(found),:);
x(months>origin,:)=repmat(factors(end,:),sum(months>origin),1);
current=weights'*x;
end
