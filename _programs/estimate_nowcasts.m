function result = estimate_nowcasts(cfg,vintage)
%ESTIMATE_NOWCASTS IP + EUROCOIN + the quarterly weighted first principal component.
source=read_source("source"+vintage+".csv",cfg.base_path);
if cfg.eval_end>source.Time(end); error('estimate_nowcasts:SourceEnd','Source ends before the reference month.'); end
origins=(cfg.first_forecast:calmonths(1):cfg.eval_end)';
scale=trade_scale(source,cfg.factor_start,cfg.first_forecast);
growth=quarterly_log_growth(source.GDP,source.Time);
predicted=NaN(numel(origins),1); counts=zeros(numel(origins),1);
terms={'intercept','ip','eurocoin','factor_1'};
coefficients=NaN(numel(origins),numel(terms)); centered_coefficients=coefficients;
contributions=coefficients; centered_contributions=coefficients;
regressor_means=NaN(numel(origins),numel(terms)-1);
factor_history=cell(numel(origins),1); training_quarters=cell(numel(origins),1);
for t=1:numel(origins)
    origin=origins(t);
    online=cfg.timing_mode=="online" && t==numel(origins);
    ip_delay=2; euro_delay=0;
    if online; ip_delay=[]; euro_delay=[]; end
    panel=origin_panel(source,origin,cfg.factor_start,scale,online);
    panel=panel(panel.Time>=cfg.factor_start,:);
    factors=monthly_factors(panel{:,:});
    [f,current_f]=factor_signals(panel.Time,factors,origin);
    [ip,current_ip]=quarterly_signal(source.Time,source.INDPROD,origin,ip_delay,'logqoq');
    [euro,current_euro]=quarterly_signal(source.Time,source.EUROCOIN,origin,euro_delay,'level');
    ip.Properties.VariableNames={'ip'}; euro.Properties.VariableNames={'eurocoin'};
    gdp=timetable(source.Time,growth,'VariableNames',{'gdp'}); gdp.Properties.DimensionNames{1}='Time';
    training=synchronize(ip,euro,f,gdp,'intersection');
    if online
        target_end=dateshift(origin,'start','quarter')+calmonths(2);
        training=training(training.Time<target_end,:);
    else
        training=training(training.Time+calmonths(1)<=origin,:);
    end
    training=rmmissing(training);
    current=[current_ip,current_euro,current_f];
    [predicted(t),beta,centered,mu]=bridge_regression(training{:,terms(2:end)},training.gdp,current);
    coefficients(t,:)=beta'; centered_coefficients(t,:)=centered';
    regressor_means(t,:)=mu;
    % Both decompositions are in decimal log growth, like the forecast.
    contributions(t,:)=[1,current].*beta';
    centered_contributions(t,:)=[1,current-mu].*centered';
    counts(t)=height(training); training_quarters{t}=training.Time;
    factor_history{t}=timetable(panel.Time,factors,'VariableNames',{'factor_1'});
    if mod(t,20)==0 || t==numel(origins)
        fprintf('Bridge: %d/%d forecast months, through %s.\n',t,numel(origins),string(origin,'yyyy-MM'));
    end
end
forecast=timetable(origins,predicted,'VariableNames',{'nowcast'}); forecast.Properties.DimensionNames{1}='Time';
folder=fullfile(cfg.base_path,'HISTORY','PREDICTION'); if ~isfolder(folder); mkdir(folder); end
path=fullfile(folder,vintage+"_bridge.csv"); writetimetable(forecast,path);
diagnostics=array2table([coefficients,counts,centered_coefficients(:,1),regressor_means], ...
    'VariableNames',[terms,{'ntrain','centered_intercept','mean_ip','mean_eurocoin','mean_factor_1'}]);
diagnostics=addvars(diagnostics,origins,'Before',1,'NewVariableNames','Time');
writetable(diagnostics,fullfile(folder,vintage+"_bridge_coefficients.csv"));
parts=array2timetable([contributions,centered_contributions],'RowTimes',origins, ...
    'VariableNames',[terms,strcat('centered_',terms)]);
parts.Properties.DimensionNames{1}='Time';
writetimetable(parts,fullfile(folder,vintage+"_bridge_contributions.csv"));
root=fileparts(fileparts(mfilename('fullpath')));
code_version=strtrim(fileread(fullfile(root,'VERSION')));
metadata=struct('model','ip_eurocoin_pca_1','model_version','2026-12-22','code_version',code_version, ...
    'vintage',vintage,'timing_mode',cfg.timing_mode,'eval_end',string(cfg.eval_end,'yyyy-MM-dd'), ...
    'factor_start',string(cfg.factor_start,'yyyy-MM-dd'),'factor_count',1, ...
    'factor_weights',[1,2,3,2,1],'produced_at',string(datetime('now','TimeZone','Europe/Rome','Format',"yyyy-MM-dd'T'HH:mm:ssXXX")), ...
    'forecast_scale','decimal quarterly log growth','covid_sign_restriction',false);
fid=fopen(replace(path,'.csv','.json'),'w'); fprintf(fid,'%s\n',jsonencode(metadata,'PrettyPrint',true)); fclose(fid);
result=struct('forecasts',forecast,'coefficients',coefficients,'counts',counts, ...
    'centered_coefficients',centered_coefficients,'regressor_means',regressor_means, ...
    'contributions',contributions,'centered_contributions',centered_contributions, ...
    'factor_history',{factor_history},'training_quarters',{training_quarters},'metadata',metadata);
save(fullfile(folder,vintage+"_bridge_diagnostics.mat"),'result');
end
